<?php
declare(strict_types=1);

require dirname(__DIR__) . '/src/bootstrap.php';

use ItaMeet\Support\Database;

try {
    Database::pdo()->query('SELECT 1');
    fwrite(STDOUT, "DB_OK\n");
    exit(0);
} catch (PDOException $e) {
    $code = (string) $e->getCode();
    fwrite(STDERR, $code . "\n");
    exit(($code === '1044' || $code === '1045') ? 2 : 1);
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}
