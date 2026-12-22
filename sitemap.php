<?php
declare(strict_types=1);
require_once __DIR__ . '/app/bootstrap.php';
header('Content-Type: application/xml; charset=utf-8');
$urls = ['/','/solucoes.html','/ecommerce.html','/desenvolvimento.html','/logistica.html','/mentorias.html','/seu-negocio.html','/quem-somos.html','/conteudos.html','/contato.html','/privacidade.html','/politicas-de-uso.html','/creditos.html','/livros-e-ebooks.html','/da-ideia-ao-lucro/','/trabalhe-pouco-ganhe-muito/','/o-seu-maior-patrimonio/','/ebook-gratuito/','/ferramentas/','/ferramentas/indicadores/','/ferramentas/conversor-de-moedas/','/ferramentas/polegadas-para-centimetros/','/ferramentas/conversor-de-medidas/','/ferramentas/calculadora-de-juros-compostos/','/ferramentas/calculadora-de-porcentagem/'];

try { foreach (db()->query("SELECT slug FROM products WHERE status='published'") as $r) { if (in_array($r['slug'], ['produto-ideia-ao-lucro', 'Produto-Ebooks', 'produto-o-seu-maior-patrimonio'], true)) continue; $urls[] = '/produto/' . rawurlencode($r['slug']); } } catch (Throwable $e) {}
try { foreach (db()->query("SELECT slug FROM publications WHERE status='published'") as $r) $urls[] = '/publicacao/' . rawurlencode($r['slug']); } catch (Throwable $e) {}
try { foreach (db()->query("SELECT slug FROM blog_posts WHERE status='published'") as $r) $urls[] = '/blog/' . rawurlencode($r['slug']); } catch (Throwable $e) {}

$base = base_url(); echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">"; foreach(array_unique($urls) as $url) echo '<url><loc>' . h($base . $url) . '</loc><lastmod>' . gmdate('Y-m-d') . '</lastmod></url>'; echo '</urlset>';
