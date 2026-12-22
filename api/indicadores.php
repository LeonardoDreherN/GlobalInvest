<?php
declare(strict_types=1);
/*
 * Indicadores do mercado para a faixa do topo e as páginas /ferramentas/.
 * GET /api/indicadores → { updated, items: { USD: { value, change, kind, time }, ... } }
 *
 * Fontes públicas, sem chave de API:
 *   moedas e bitcoin  AwesomeAPI (economia.awesomeapi.com.br)
 *   bolsas            Yahoo Finance (cotação com atraso de ~15 min)
 *   Selic e IPCA      Banco Central, séries SGS 432 e 13522
 *
 * O resultado fica guardado por 5 minutos num arquivo temporário: o site inteiro faz
 * no máximo uma consulta às fontes a cada 5 minutos, por mais visitas que tenha.
 * Se uma fonte falhar, o último valor conhecido dela é mantido.
 * Não usa o banco de dados.
 */

const IND_TTL = 300;
const IND_CACHE = 'gib-indicadores.json';

const IND_CURRENCIES = ['USD', 'EUR', 'GBP', 'ARS', 'CNY', 'JPY', 'CHF', 'CAD', 'AUD', 'BTC'];
const IND_INDICES = ['IBOV' => '^BVSP', 'DJI' => '^DJI', 'SPX' => '^GSPC', 'IXIC' => '^IXIC'];
const IND_BCB = ['SELIC' => 432, 'IPCA' => 13522];

function ind_send(array $data): never {
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    // O CDN da Vercel pode reaproveitar a resposta por 5 min; o navegador, por 1 min.
    header('Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Busca várias URLs em paralelo. @return array<string, ?string> corpo de cada resposta (null se falhou) */
function ind_fetch_all(array $urls): array {
    $mh = curl_multi_init();
    $handles = [];
    foreach ($urls as $key => $url) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; GlobalInvestBrasil/1.0)',
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }
    do {
        $status = curl_multi_exec($mh, $running);
        if ($running) curl_multi_select($mh, 1.0);
    } while ($running && $status === CURLM_OK);
    $out = [];
    foreach ($handles as $key => $ch) {
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $body = curl_multi_getcontent($ch);
        $out[$key] = ($code >= 200 && $code < 300 && is_string($body) && $body !== '') ? $body : null;
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);
    return $out;
}

/** Lê cotação, variação do dia e horário de uma resposta do Yahoo Finance (chart v8). */
function ind_yahoo(?string $body): ?array {
    $meta = json_decode($body ?? '', true)['chart']['result'][0]['meta'] ?? null;
    if (!is_array($meta) || !is_numeric($meta['regularMarketPrice'] ?? null)) return null;
    $price = (float) $meta['regularMarketPrice'];
    $change = $meta['regularMarketChangePercent'] ?? null;
    $prev = $meta['chartPreviousClose'] ?? $meta['previousClose'] ?? null;
    if (!is_numeric($change) && is_numeric($prev) && (float) $prev > 0) $change = ($price / (float) $prev - 1) * 100;
    return ['value' => $price, 'change' => is_numeric($change) ? round((float) $change, 3) : null, 'time' => (int) ($meta['regularMarketTime'] ?? 0) * 1000];
}

function ind_collect(): array {
    $urls = ['fx' => 'https://economia.awesomeapi.com.br/json/last/' . implode(',', array_map(fn($c) => $c . '-BRL', IND_CURRENCIES))];
    foreach (IND_INDICES as $id => $symbol) $urls[$id] = 'https://query1.finance.yahoo.com/v8/finance/chart/' . rawurlencode($symbol) . '?range=1d&interval=1d';
    foreach (IND_BCB as $id => $serie) $urls[$id] = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.' . $serie . '/dados/ultimos/1?formato=json';
    $raw = ind_fetch_all($urls);
    $items = [];

    $fx = json_decode($raw['fx'] ?? '', true);
    if (is_array($fx)) {
        foreach (IND_CURRENCIES as $c) {
            $q = $fx[$c . 'BRL'] ?? null;
            if (!is_array($q) || !is_numeric($q['bid'] ?? null)) continue;
            $items[$c] = ['value' => (float) $q['bid'], 'change' => is_numeric($q['pctChange'] ?? null) ? round((float) $q['pctChange'], 3) : null, 'kind' => 'brl', 'time' => (int) ($q['timestamp'] ?? 0) * 1000];
        }
    }

    foreach (IND_INDICES as $id => $symbol) {
        $q = ind_yahoo($raw[$id] ?? null);
        if ($q) $items[$id] = $q + ['kind' => 'pts'];
    }

    // A AwesomeAPI às vezes recusa servidores na nuvem; aí as moedas que faltarem vêm do Yahoo.
    $missing = array_values(array_filter(IND_CURRENCIES, fn($c) => !isset($items[$c])));
    if ($missing) {
        $yurls = [];
        // Bitcoin não tem par em reais no Yahoo: vem em dólar e é convertido pelo dólar do momento.
        foreach ($missing as $c) $yurls[$c] = 'https://query1.finance.yahoo.com/v8/finance/chart/' . rawurlencode($c === 'BTC' ? 'BTC-USD' : $c . 'BRL=X') . '?range=1d&interval=1d';
        $btc = null;
        foreach (ind_fetch_all($yurls) as $c => $body) {
            $q = ind_yahoo($body);
            if (!$q) continue;
            if ($c === 'BTC') { $btc = $q; continue; }
            $items[$c] = $q + ['kind' => 'brl'];
        }
        if ($btc && isset($items['USD'])) $items['BTC'] = ['value' => round($btc['value'] * $items['USD']['value'], 2), 'kind' => 'brl'] + $btc;
    }

    foreach (IND_BCB as $id => $serie) {
        $row = json_decode($raw[$id] ?? '', true)[0] ?? null;
        if (!is_array($row) || !is_numeric($row['valor'] ?? null)) continue;
        $date = DateTime::createFromFormat('d/m/Y', (string) ($row['data'] ?? ''), new DateTimeZone('America/Sao_Paulo'));
        $items[$id] = ['value' => (float) $row['valor'], 'change' => null, 'kind' => 'pct', 'date' => $date ? $date->format('Y-m-d') : null];
    }
    return $items;
}

$file = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . IND_CACHE;
$cached = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
$fresh = is_array($cached) && isset($cached['fetched']) && time() - (int) $cached['fetched'] < IND_TTL;
if ($fresh) ind_send(['updated' => $cached['updated'], 'items' => $cached['items']]);

// Só um processo consulta as fontes por vez; os outros devolvem o cache que houver.
$lock = fopen($file . '.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB) && is_array($cached)) {
    ind_send(['updated' => $cached['updated'], 'items' => $cached['items']]);
}

$items = ind_collect() + (is_array($cached['items'] ?? null) ? $cached['items'] : []);
$data = ['fetched' => time(), 'updated' => gmdate(DATE_ATOM), 'items' => $items];
if ($items) @file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE), LOCK_EX);
if ($lock) { flock($lock, LOCK_UN); fclose($lock); }

if (!$items) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['error' => 'Indicadores indisponíveis no momento.', 'items' => (object) []]);
    exit;
}
ind_send(['updated' => $data['updated'], 'items' => $items]);
