<?php
declare(strict_types=1);

require dirname(__DIR__, 2) . '/src/bootstrap.php';

use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Jwt;
use ItaMeet\Support\Validator;

$failures = 0;
$assert = static function (bool $condition, string $label) use (&$failures): void {
    if ($condition) {
        echo "[ok] {$label}\n";
    } else {
        $failures++;
        echo "[fail] {$label}\n";
    }
};

$secret = 'test-secret';
$token = Jwt::encode(['sub' => 'p_1', 'exp' => time() + 60], $secret);
$decoded = Jwt::decode($token, $secret);
$assert(is_array($decoded) && $decoded['sub'] === 'p_1', 'signed JWT round-trips');
$assert(Jwt::decode($token, 'wrong-secret') === null, 'JWT rejects a wrong secret');
$assert(Jwt::decode($token . 'x', $secret) === null, 'JWT rejects tampering');
$expired = Jwt::encode(['exp' => time() - 60], $secret);
$assert(Jwt::decode($expired, $secret) === null, 'JWT rejects expiration');

$assert(Validator::email(' Person@Example.com ') === 'person@example.com', 'email is normalized');
try {
    Validator::password('short');
    $assert(false, 'short password is rejected');
} catch (ApiException $e) {
    $assert($e->errorCode === 'validation_failed', 'short password is rejected');
}
$service = new MeetingService();
$room = $service->roomName(['id' => 42]);
$assert($room === 'ik_42', 'meeting room names are opaque and stable');

$assert(Validator::timezone('Asia/Dili') === 'Asia/Dili', 'valid timezone is kept');
$assert(Validator::timezone('Not/AZone') === 'UTC', 'invalid timezone falls back to UTC');

if ($failures > 0) {
    fwrite(STDERR, "\n{$failures} PHP test(s) failed.\n");
    exit(1);
}
echo "\nAll PHP tests passed.\n";
