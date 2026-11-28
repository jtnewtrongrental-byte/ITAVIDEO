<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$iconDir = $root . '/icons';
if (!is_dir($iconDir)) {
    mkdir($iconDir, 0775, true);
}

$size = 512;
$img = imagecreatetruecolor($size, $size);
imagesavealpha($img, true);
$teal = imagecolorallocate($img, 15, 118, 110);
$deep = imagecolorallocate($img, 7, 17, 31);
$coral = imagecolorallocate($img, 251, 113, 133);
$white = imagecolorallocate($img, 240, 253, 250);
$glow = imagecolorallocatealpha($img, 45, 212, 191, 110);
imagefill($img, 0, 0, $deep);

for ($i = 0; $i < 220; $i++) {
    $alpha = 0;
    $color = imagecolorallocatealpha($img, 15 + (int) ($i / 12), 118 - (int) ($i / 8), 110 - (int) ($i / 10), 0);
    imagefilledellipse($img, 256, 256, 430 - $i, 430 - $i, $color);
}

imagefilledellipse($img, 400, 118, 74, 74, $coral);
imagefilledellipse($img, 400, 118, 46, 46, $deep);

$font = 'C:\\Windows\\Fonts\\arialbd.ttf';
if (is_file($font)) {
    $text = 'IT';
    $bbox = imagettfbbox(190, 0, $font, $text);
    $w = $bbox[2] - $bbox[0];
    $x = (int) ((512 - $w) / 2) - 6;
    imagettftext($img, 190, 0, $x, 336, $white, $font, $text);
} else {
    imagestring($img, 5, 210, 240, 'IT', $white);
}

imagepng($img, $iconDir . '/icon-512.png');
$small = imagescale($img, 192, 192);
imagepng($small, $iconDir . '/icon-192.png');
imagepng($img, $iconDir . '/icon-maskable-512.png');
imagedestroy($small);
imagedestroy($img);

$svg = <<<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2dd4bf"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="#07111f"/>
  <rect x="8" y="8" width="48" height="48" rx="14" fill="url(#g)"/>
  <circle cx="47" cy="16" r="6" fill="#fb7185"/>
  <circle cx="47" cy="16" r="3.5" fill="#07111f"/>
  <text x="32" y="43" font-family="Segoe UI, Arial, sans-serif" font-size="25" font-weight="800" text-anchor="middle" fill="#f0fdfa">IT</text>
</svg>
SVG;
file_put_contents($iconDir . '/favicon.svg', $svg);
echo "icons generated\n";
