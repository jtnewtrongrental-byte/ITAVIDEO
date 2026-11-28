<?php
declare(strict_types=1);

use ItaMeet\Support\Config;
use ItaMeet\Support\Settings;

require_once __DIR__ . '/src/bootstrap.php';

$settings = Settings::all();
$siteName = (string) ($settings['site_name'] ?? 'ITA Meet');
$tagline = (string) ($settings['site_tagline'] ?? 'Meet smarter. Together.');
$primary = (string) ($settings['brand_primary'] ?? '#0f766e');
$accent = (string) ($settings['brand_accent'] ?? '#fb7185');
$base = Config::basePath() !== '' ? Config::basePath() : '';
$manifestFile = ITA_ROOT . '/assets/.vite/manifest.json';
$entry = null;
$cssFiles = [];
if (is_file($manifestFile)) {
    $manifest = json_decode((string) file_get_contents($manifestFile), true);
    if (is_array($manifest)) {
        $entry = $manifest['index.html'] ?? $manifest['src/main.tsx'] ?? null;
        if (!is_array($entry)) {
            foreach ($manifest as $candidate) {
                if (is_array($candidate) && !empty($candidate['isEntry'])) {
                    $entry = $candidate;
                    break;
                }
            }
        }
        if (is_array($entry)) {
            $cssFiles = $entry['css'] ?? [];
        }
    }
}
$assetUrl = static function (string $file) use ($base): string {
    $file = ltrim(str_replace('\\', '/', $file), '/');
    return $base . '/assets/' . $file;
};
$nonce = (string) ($GLOBALS['ita_csp_nonce'] ?? '');
$config = [
    'baseUrl' => Config::appUrl(),
    'apiBase' => Config::appUrl('api'),
    'siteName' => $siteName,
    'siteTagline' => $tagline,
    'brandPrimary' => $primary,
    'brandAccent' => $accent,
    'realtimeUrl' => Config::realtimePublicUrl(),
    'csrf' => \ItaMeet\Support\Csrf::token(),
    'authenticated' => \ItaMeet\Support\Auth::user() !== null,
];
?>
<!doctype html>
<html lang="en" data-theme="dark">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#07111f">
    <meta name="description" content="<?= htmlspecialchars($tagline, ENT_QUOTES) ?>">
    <meta name="color-scheme" content="dark light">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="<?= htmlspecialchars($siteName, ENT_QUOTES) ?>">
    <title><?= htmlspecialchars($siteName, ENT_QUOTES) ?></title>
    <link rel="manifest" href="<?= $base ?>/manifest.php">
    <link rel="icon" type="image/svg+xml" href="<?= $base ?>/icons/favicon.svg">
    <link rel="apple-touch-icon" href="<?= $base ?>/icons/icon-192.png">
    <style nonce="<?= htmlspecialchars($nonce, ENT_QUOTES) ?>">
        :root {
            --brand: <?= htmlspecialchars($primary, ENT_QUOTES) ?>;
            --brand-2: <?= htmlspecialchars($accent, ENT_QUOTES) ?>;
        }
        html, body { margin: 0; min-height: 100%; background: #07111f; color: #e8f1f8; }
        #boot { min-height: 100vh; display: grid; place-items: center; font-family: "Manrope Variable", "Segoe UI", system-ui, sans-serif; }
        .boot-card { width: min(560px, calc(100vw - 40px)); padding: 34px; border-radius: 22px; background: linear-gradient(145deg, rgba(20,184,166,.16), rgba(15,23,42,.82)); border: 1px solid rgba(148,163,184,.22); box-shadow: 0 30px 90px rgba(0,0,0,.45); }
        .boot-card h1 { margin: 0 0 8px; font-size: 30px; letter-spacing: -0.03em; }
        .boot-card p { color: #9fb2c4; line-height: 1.65; margin: 0 0 18px; }
        .boot-card code { background: rgba(2,6,23,.65); padding: 3px 7px; border-radius: 7px; color: #7dd3c7; }
        .boot-orb { width: 58px; height: 58px; border-radius: 18px; display: grid; place-items: center; background: linear-gradient(135deg, var(--brand), var(--brand-2)); font-weight: 800; font-size: 22px; color: #02110f; margin-bottom: 20px; }
        @media (prefers-reduced-motion: no-preference) { .boot-orb { animation: float 3s ease-in-out infinite; } @keyframes float { 50% { transform: translateY(-5px) rotate(-2deg); } } }
    </style>
    <?php foreach ($cssFiles as $css): ?>
        <link rel="stylesheet" href="<?= htmlspecialchars($assetUrl((string) $css), ENT_QUOTES) ?>">
    <?php endforeach; ?>
    <?php if (is_array($entry)): ?>
        <link rel="modulepreload" href="<?= htmlspecialchars($assetUrl((string) $entry['file']), ENT_QUOTES) ?>">
    <?php endif; ?>
</head>
<body>
<div id="root">
    <div id="boot">
        <div class="boot-card">
            <div class="boot-orb">IT</div>
            <h1><?= htmlspecialchars($siteName, ENT_QUOTES) ?></h1>
            <p><?= htmlspecialchars($tagline, ENT_QUOTES) ?></p>
            <?php if (!is_array($entry)): ?>
                <p>The application bundle has not been built yet. Run <code>npm run build</code> from the project folder, then refresh.</p>
            <?php else: ?>
                <p>Loading your meeting space…</p>
            <?php endif; ?>
        </div>
    </div>
</div>
<script nonce="<?= htmlspecialchars($nonce, ENT_QUOTES) ?>">window.__ITAMEET__ = <?= json_encode($config, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
<?php if (is_array($entry)): ?>
    <script type="module" nonce="<?= htmlspecialchars($nonce, ENT_QUOTES) ?>" src="<?= htmlspecialchars($assetUrl((string) $entry['file']), ENT_QUOTES) ?>"></script>
<?php endif; ?>
</body>
</html>
