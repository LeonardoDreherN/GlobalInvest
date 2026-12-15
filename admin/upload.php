<?php
declare(strict_types=1);
// Recebe uma foto do painel (botão "Escolher foto") e devolve o endereço público dela.
require_once __DIR__ . '/../app/auth.php';
require_once __DIR__ . '/../app/storage.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') json_response(['error' => 'Método não permitido.'], 405);
if (!current_admin()) json_response(['error' => 'Sua sessão expirou. Entre de novo no painel e tente outra vez.'], 401);

// Arquivo maior que o post_max_size do PHP chega com $_POST e $_FILES vazios.
if (empty($_POST) && empty($_FILES) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    json_response(['error' => 'A foto é grande demais. Use uma imagem de até 10 MB.'], 413);
}
if (!hash_equals($_SESSION['csrf'] ?? '', (string) ($_POST['csrf'] ?? ''))) {
    json_response(['error' => 'Sessão expirada. Atualize a página e tente novamente.'], 419);
}
if (!storage_config()) {
    json_response(['error' => 'O envio de fotos ainda não foi configurado no servidor. Avise o suporte técnico.'], 503);
}

$f = $_FILES['file'] ?? null;
$err = is_array($f) ? (int) ($f['error'] ?? UPLOAD_ERR_NO_FILE) : UPLOAD_ERR_NO_FILE;
if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) json_response(['error' => 'A foto é grande demais. Use uma imagem de até 10 MB.'], 413);
if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) json_response(['error' => 'Nenhuma foto recebida. Tente escolher o arquivo de novo.'], 400);
if ($f['size'] > STORAGE_MAX_BYTES) json_response(['error' => 'A foto é grande demais. Use uma imagem de até 10 MB.'], 413);

// O tipo é conferido pelo conteúdo do arquivo, não pelo nome (SVG e outros formatos são recusados).
$types = [IMAGETYPE_JPEG => ['image/jpeg', 'jpg'], IMAGETYPE_PNG => ['image/png', 'png'], IMAGETYPE_WEBP => ['image/webp', 'webp'], IMAGETYPE_GIF => ['image/gif', 'gif']];
$info = @getimagesize($f['tmp_name']);
if (!$info || !isset($types[$info[2]])) json_response(['error' => 'Formato não aceito. Envie uma foto JPG, PNG, WebP ou GIF.'], 415);
[$mime, $ext] = $types[$info[2]];

try {
    $bytes = (string) file_get_contents($f['tmp_name']);
    $url = storage_upload($bytes, $mime, storage_object_path((string) ($f['name'] ?? ''), $ext));
    json_response(['url' => $url, 'width' => $info[0], 'height' => $info[1]]);
} catch (Throwable $e) {
    json_response(['error' => $e->getMessage()], 502);
}
