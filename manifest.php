<?php
declare(strict_types=1);

use ItaMeet\Support\Config;
use ItaMeet\Support\Settings;

require_once __DIR__ . '/src/bootstrap.php';

$settings = Settings::all();
$base = Config::basePath() !== '' ? Config::basePath() : '';
$name = (string) ($settings['site_name'] ?? 'ITA Meet');
$tagline = (string) ($settings['site_tagline'] ?? 'Meet smarter. Together.');
$manifest = [
    'id' => $base . '/',
    'name' => $name,
    'short_name' => preg_replace('/\s+/', '', $name) ?: 'ITAMeet',
    'description' => $tagline,
    'start_url' => $base . '/',
    'scope' => $base . '/',
    'display' => 'standalone',
    'orientation' => 'any',
    'background_color' => '#07111f',
    'theme_color' => '#07111f',
    'categories' => ['productivity', 'business'],
    'prefer_related_applications' => false,
    'icons' => [
        ['src' => $base . '/icons/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
        ['src' => $base . '/icons/icon-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
        ['src' => $base . '/icons/icon-maskable-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'],
    ],
    'shortcuts' => [
        ['name' => 'Start instant meeting', 'short_name' => 'New meeting', 'url' => $base . '/dashboard?action=new'],
        ['name' => 'Join a meeting', 'short_name' => 'Join', 'url' => $base . '/join'],
    ],
];
header('Content-Type: application/manifest+json; charset=utf-8');
header('Cache-Control: public, max-age=3600');
echo json_encode($manifest, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
