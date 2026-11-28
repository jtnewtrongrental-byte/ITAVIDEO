<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$envPath = $root . '/.env';
if (is_file($envPath)) {
    fwrite(STDOUT, ".env already exists; leaving it unchanged.\n");
    exit(0);
}

function randomHex(int $bytes): string
{
    return bin2hex(random_bytes($bytes));
}

$values = [
    'APP_ENV' => 'local',
    'APP_DEBUG' => 'true',
    'APP_URL' => 'http://localhost/ITAVIDEO',
    'APP_KEY' => randomHex(32),
    'DB_HOST' => '127.0.0.1',
    'DB_PORT' => '3306',
    'DB_NAME' => 'itameet',
    'DB_USER' => 'itameet',
    'DB_PASS' => randomHex(18),
    'DB_ROOT_USER' => 'root',
    'DB_ROOT_PASS' => '',
    'LIVEKIT_URL' => 'ws://localhost:7880',
    'LIVEKIT_API_URL' => 'http://localhost:7880',
    'LIVEKIT_API_KEY' => 'itameet',
    'LIVEKIT_API_SECRET' => randomHex(32),
    'LIVEKIT_ROOM_PREFIX' => 'ik_',
    'REALTIME_URL' => 'http://localhost:3001',
    'REALTIME_INTERNAL_URL' => 'http://127.0.0.1:3001',
    'REALTIME_SERVICE_KEY' => randomHex(32),
    'MAIL_DRIVER' => 'log',
    'UPLOAD_MAX_BYTES' => '10485760',
    'RECORDING_MAX_BYTES' => '2147483648',
];

$lines = [];
foreach ($values as $key => $value) {
    $lines[] = $key . '=' . $value;
}
file_put_contents($envPath, implode("\n", $lines) . "\n");
fwrite(STDOUT, "[ok] generated .env with fresh application secrets\n");
