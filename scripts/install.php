<?php
declare(strict_types=1);

use ItaMeet\Support\Config;
use ItaMeet\Support\Database;

require_once dirname(__DIR__) . '/src/bootstrap.php';

$options = [];
foreach (array_slice($argv, 1) as $arg) {
    if (preg_match('/^--([a-z-]+)=(.*)$/', $arg, $m)) {
        $options[$m[1]] = $m[2];
    }
}

$root = ITA_ROOT;
foreach (['storage', 'storage/logs', 'storage/uploads', 'storage/recordings', 'storage/run', 'bin'] as $dir) {
    if (!is_dir($root . '/' . $dir)) {
        mkdir($root . '/' . $dir, 0775, true);
    }
}

$dbName = Config::get('DB_NAME', 'itameet');
$dbUser = Config::get('DB_USER', 'itameet');
$dbPass = Config::get('DB_PASS');
if ($dbPass === '') {
    fwrite(STDERR, "DB_PASS is empty in .env. Generate a password first.\n");
    exit(1);
}

$rootUser = $options['db-root-user'] ?? Config::get('DB_ROOT_USER', 'root');
$rootPass = $options['db-root-pass'] ?? Config::get('DB_ROOT_PASS', '');

try {
    $rootPdo = new PDO(
        sprintf('mysql:host=%s;port=%d;charset=utf8mb4', Config::get('DB_HOST', '127.0.0.1'), Config::int('DB_PORT', 3306)),
        $rootUser,
        $rootPass,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    $rootPdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $quotedPass = $rootPdo->quote($dbPass);
    foreach (['localhost', '127.0.0.1'] as $host) {
        $rootPdo->exec("CREATE USER IF NOT EXISTS '{$dbUser}'@'{$host}' IDENTIFIED BY {$quotedPass}");
        $rootPdo->exec("ALTER USER '{$dbUser}'@'{$host}' IDENTIFIED BY {$quotedPass}");
        $rootPdo->exec("GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES ON `{$dbName}`.* TO '{$dbUser}'@'{$host}'");
    }
    $rootPdo->exec('FLUSH PRIVILEGES');
    echo "[ok] database and app user ready\n";
} catch (Throwable $e) {
    fwrite(STDERR, "[error] could not prepare database: {$e->getMessage()}\n");
    fwrite(STDERR, "Set DB_ROOT_USER / DB_ROOT_PASS in .env or pass --db-root-user / --db-root-pass.\n");
    exit(1);
}

$pdo = Database::pdo();
$schema = file_get_contents($root . '/database/schema.sql');
if ($schema === false) {
    fwrite(STDERR, "[error] database/schema.sql is missing\n");
    exit(1);
}
$statements = preg_split('/;\s*\n/', $schema);
foreach ($statements as $statement) {
    $statement = trim($statement);
    if ($statement === '' || str_starts_with($statement, '--')) {
        continue;
    }
    $pdo->exec($statement);
}
echo "[ok] schema applied\n";

$adminEmail = $options['admin-email'] ?? 'admin@itameet.local';
$admin = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
$admin->execute([$adminEmail]);
$existingAdmin = $admin->fetch();
$generatedPassword = null;
if (!$existingAdmin) {
    $adminPassword = $options['admin-password'] ?? null;
    if (!$adminPassword) {
        $generatedPassword = 'Ita-' . rtrim(strtr(base64_encode(random_bytes(9)), '+/', 'Az'), '=');
        $adminPassword = $generatedPassword;
    }
    $stmt = $pdo->prepare('INSERT INTO users (email, password_hash, display_name, role, timezone) VALUES (?, ?, ?, "admin", ?)');
    $stmt->execute([$adminEmail, password_hash($adminPassword, PASSWORD_ARGON2ID), 'ITA Admin', $options['timezone'] ?? 'Asia/Dili']);
    echo "[ok] admin account created: {$adminEmail}\n";
    if ($generatedPassword !== null) {
        $credentials = "ITA Meet administrator\nEmail: {$adminEmail}\nPassword: {$generatedPassword}\n"
            . "Change this password after signing in.\nGenerated: " . gmdate('c') . "\n";
        file_put_contents($root . '/storage/install-credentials.txt', $credentials);
        echo "[ok] credentials written to storage/install-credentials.txt\n";
        echo "     Password: {$generatedPassword}\n";
    }
} else {
    echo "[ok] admin account already exists: {$adminEmail}\n";
}

$yaml = "port: 7880\n"
    . "rtc:\n  tcp_port: 7881\n  udp_port: 7882\n  use_external_ip: false\n  use_ice_lite: false\n"
    . "keys:\n  " . Config::get('LIVEKIT_API_KEY', 'itameet') . ': ' . Config::get('LIVEKIT_API_SECRET') . "\n"
    . "webhook:\n  api_key: " . Config::get('LIVEKIT_API_KEY', 'itameet') . "\n  urls:\n    - http://127.0.0.1:3001/internal/livekit/webhook\n"
    . "room:\n  auto_create: true\n  empty_timeout: 300\n  departure_timeout: 20\n  max_participants: 100\n"
    . "logging:\n  level: info\n  pion_level: error\n";
file_put_contents($root . '/server/livekit.yaml', $yaml);
echo "[ok] LiveKit config refreshed\n";

if (!is_writable($root . '/storage')) {
    fwrite(STDERR, "[warn] storage is not writable by PHP. Grant the Apache account modify rights.\n");
}
echo "\nInstall complete.\n";
echo "App URL: " . Config::appUrl() . "\n";
echo "Admin:   {$adminEmail}\n";
if ($generatedPassword !== null) {
    echo "Password: {$generatedPassword}\n";
}
echo "Next: start LiveKit and the realtime server, then open the app.\n";
