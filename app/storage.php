<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

/*
 * Fotos enviadas pelo painel ficam no Supabase Storage, não no disco do Render:
 * o disco do Render é apagado a cada deploy/reinício e as fotos sumiriam.
 *
 * Variáveis de ambiente (Render → Environment):
 *   SUPABASE_URL               ex.: https://xxxxxxxxxxxx.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY  Supabase → Project Settings → API → service_role (secreta, nunca no front)
 *   SUPABASE_BUCKET            opcional, padrão "midia" (criado automaticamente como público)
 */

const STORAGE_MAX_BYTES = 10 * 1024 * 1024;
const STORAGE_ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function storage_config(): ?array {
    $url = rtrim((string) (getenv('SUPABASE_URL') ?: ''), '/');
    $key = trim((string) (getenv('SUPABASE_SERVICE_ROLE_KEY') ?: ''));
    if ($url === '' || $key === '') return null;
    return ['url' => $url, 'key' => $key, 'bucket' => (string) (getenv('SUPABASE_BUCKET') ?: 'midia')];
}

/** @return array{0:int,1:string} status HTTP e corpo da resposta */
function storage_request(array $c, string $method, string $path, string $body, string $contentType, array $headers = []): array {
    $ch = curl_init($c['url'] . '/storage/v1/' . $path);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_POSTFIELDS => $body,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 60,
        // Chave antiga (service_role, JWT "eyJ...") vai também no Authorization. A nova
        // (secret, "sb_secret_...") não é JWT: vai só no apikey e o Supabase gera o acesso.
        CURLOPT_HTTPHEADER => array_merge(
            str_starts_with($c['key'], 'eyJ') ? ['Authorization: Bearer ' . $c['key']] : [],
            ['apikey: ' . $c['key'], 'Content-Type: ' . $contentType],
            $headers
        ),
    ]);
    $res = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($res === false) throw new RuntimeException('Não foi possível falar com o armazenamento de fotos (' . $err . ').');
    return [$status, (string) $res];
}

function storage_create_bucket(array $c): void {
    [$status, $body] = storage_request($c, 'POST', 'bucket', json_encode([
        'id' => $c['bucket'],
        'name' => $c['bucket'],
        'public' => true,
        'file_size_limit' => STORAGE_MAX_BYTES,
        'allowed_mime_types' => STORAGE_ALLOWED_MIME,
    ]), 'application/json');
    if ($status >= 300 && stripos($body, 'already exists') === false && $status !== 409) {
        throw new RuntimeException('Não foi possível criar a pasta de fotos no Supabase (HTTP ' . $status . ').');
    }
}

/** Envia os bytes e devolve o endereço público da foto. */
function storage_upload(string $bytes, string $mime, string $objectPath): string {
    $c = storage_config();
    if (!$c) throw new RuntimeException('O envio de fotos ainda não foi configurado no servidor.');
    $encodedPath = implode('/', array_map('rawurlencode', explode('/', $objectPath)));
    $send = fn() => storage_request($c, 'POST', 'object/' . rawurlencode($c['bucket']) . '/' . $encodedPath, $bytes, $mime, [
        'Cache-Control: max-age=31536000',
        'x-upsert: false',
    ]);
    [$status, $body] = $send();
    if ($status >= 300 && stripos($body, 'bucket not found') !== false) {
        storage_create_bucket($c);
        [$status, $body] = $send();
    }
    if ($status >= 300) {
        error_log('Supabase Storage upload falhou: HTTP ' . $status . ' ' . substr($body, 0, 300));
        throw new RuntimeException('O armazenamento recusou a foto (HTTP ' . $status . '). Tente de novo.');
    }
    return $c['url'] . '/storage/v1/object/public/' . rawurlencode($c['bucket']) . '/' . $encodedPath;
}

/** Nome de arquivo amigável para SEO: "reuniao-com-clientes-3f9a1c2b.webp" dentro de "2026/12/". */
function storage_object_path(string $originalName, string $ext): string {
    $base = pathinfo($originalName, PATHINFO_FILENAME);
    $base = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $base) ?: '';
    $base = trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower($base)), '-');
    $base = substr($base, 0, 50) ?: 'foto';
    return gmdate('Y/m') . '/' . $base . '-' . bin2hex(random_bytes(4)) . '.' . $ext;
}
