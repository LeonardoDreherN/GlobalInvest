<?php
declare(strict_types=1);
/*
 * Uso ÚNICO. Cria os artigos de vídeo em blog_posts a partir de
 * database/artigos-video.json. Exige login no /admin/.
 *
 * Entram já PUBLICADOS: aparecem na aba Artigos de /conteudos.html na hora.
 * pelo painel. Rodar de novo não duplica — atualiza o artigo de mesmo slug,
 * e NÃO mexe no status, para não republicar o que você arquivou.
 *
 * Depois de conferir, APAGUE este arquivo.
 */
require_once __DIR__ . '/app/auth.php';
require_admin();
header('Content-Type: text/plain; charset=utf-8');

$json = __DIR__ . '/database/artigos-video.json';
if (!is_file($json)) { echo "database/artigos-video.json não encontrado.\n"; exit; }
$artigos = json_decode((string) file_get_contents($json), true) ?: [];
if (!$artigos) { echo "JSON vazio ou inválido.\n"; exit; }

$pdo = db();

// Mapa slug da categoria -> id, para não depender da ordem do seed.
$cats = [];
foreach ($pdo->query("SELECT id, slug FROM blog_categories") as $r) {
    $cats[$r['slug']] = (int) $r['id'];
}

$insert = $pdo->prepare(
    "INSERT INTO blog_posts
       (category_id, title, slug, excerpt, content, image_url, image_alt,
        author_name, seo_title, seo_description, status, published_at)
     VALUES
       (:cat, :title, :slug, :excerpt, :content, :image_url, :image_alt,
        :author, :seo_title, :seo_description, 'published', NOW())"
);
$update = $pdo->prepare(
    "UPDATE blog_posts SET
       category_id = :cat, title = :title, excerpt = :excerpt, content = :content,
       image_url = :image_url, image_alt = :image_alt, author_name = :author,
       seo_title = :seo_title, seo_description = :seo_description, updated_at = NOW()
     WHERE slug = :slug"
);
$existe = $pdo->prepare("SELECT status FROM blog_posts WHERE slug = :slug");

$novos = 0; $atualizados = 0; $erros = 0;
foreach ($artigos as $a) {
    $slug = (string) ($a['slug'] ?? '');
    if ($slug === '') { echo "IGNORADO  (sem slug)\n"; $erros++; continue; }

    $catSlug = (string) ($a['category'] ?? '');
    if ($catSlug !== '' && !isset($cats[$catSlug])) {
        echo "ERRO      {$slug}: categoria '{$catSlug}' não existe em blog_categories\n";
        $erros++;
        continue;
    }

    $dados = [
        ':cat'             => $catSlug !== '' ? $cats[$catSlug] : null,
        ':title'           => (string) ($a['title'] ?? ''),
        ':slug'            => $slug,
        ':excerpt'         => (string) ($a['excerpt'] ?? ''),
        ':content'         => (string) ($a['content'] ?? ''),
        ':image_url'       => (string) ($a['image_url'] ?? ''),
        ':image_alt'       => (string) ($a['image_alt'] ?? ''),
        ':author'          => (string) ($a['author_name'] ?? 'Professor Jorge Dadalt'),
        ':seo_title'       => (string) ($a['seo_title'] ?? ''),
        ':seo_description' => (string) ($a['seo_description'] ?? ''),
    ];

    try {
        $existe->execute([':slug' => $slug]);
        $atual = $existe->fetchColumn();
        if ($atual === false) {
            $insert->execute($dados);
            echo "CRIADO    {$slug}  (publicado)\n";
            $novos++;
        } else {
            $update->execute($dados);
            echo "ATUALIZADO {$slug}  (status mantido: {$atual})\n";
            $atualizados++;
        }
    } catch (Throwable $e) {
        echo "ERRO      {$slug}: " . $e->getMessage() . "\n";
        $erros++;
    }
}

echo "\n--------------------------------------------\n";
echo "criados: {$novos}  |  atualizados: {$atualizados}  |  erros: {$erros}\n";
echo "Pronto. Confira em /conteudos.html (aba Artigos) e edite em /admin/ se quiser.
";
