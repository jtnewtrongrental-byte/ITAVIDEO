<?php
declare(strict_types=1);

use ItaMeet\Controllers\AdminController;
use ItaMeet\Controllers\AttendanceController;
use ItaMeet\Controllers\AuthController;
use ItaMeet\Controllers\ChatController;
use ItaMeet\Controllers\ConfigController;
use ItaMeet\Controllers\FileController;
use ItaMeet\Controllers\IntelligenceController;
use ItaMeet\Controllers\MeetingController;
use ItaMeet\Controllers\PollController;
use ItaMeet\Controllers\QuestionController;
use ItaMeet\Controllers\RecordingController;
use ItaMeet\Support\Csrf;
use ItaMeet\Support\Request;
use ItaMeet\Support\Response;
use ItaMeet\Support\Router;

require_once dirname(__DIR__) . '/src/bootstrap.php';

$method = Request::method();
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$path = Request::path();
if (!str_starts_with($path, '/api')) {
    Response::error('not_found', 'Not found.', 404);
}

Csrf::requireValid();

$router = new Router();

$router->add('GET', '/api/health', static fn () => ConfigController::health());
$router->add('GET', '/api/config', static fn () => ConfigController::handlePublic());
$router->add('GET', '/api/auth/me', static fn () => AuthController::me());
$router->add('POST', '/api/auth/register', static fn () => AuthController::register());
$router->add('POST', '/api/auth/login', static fn () => AuthController::login());
$router->add('POST', '/api/auth/logout', static fn () => AuthController::logout());
$router->add('POST', '/api/auth/forgot-password', static fn () => AuthController::forgotPassword());
$router->add('POST', '/api/auth/reset-password', static fn () => AuthController::resetPassword());
$router->add('PATCH', '/api/users/me', static fn () => AuthController::updateProfile());
$router->add('POST', '/api/users/me/avatar', static fn () => FileController::avatar());

$router->add('GET', '/api/meetings', static fn () => MeetingController::index());
$router->add('POST', '/api/meetings', static fn () => MeetingController::create());
$router->add('POST', '/api/meetings/join', static fn () => MeetingController::join());
$router->add('GET', '/api/meetings/code/{code}', static fn (array $p) => MeetingController::byCode($p));
$router->add('GET', '/api/meetings/{id}', static fn (array $p) => MeetingController::show($p));
$router->add('PATCH', '/api/meetings/{id}', static fn (array $p) => MeetingController::update($p));
$router->add('POST', '/api/meetings/{id}/start', static fn (array $p) => MeetingController::start($p));
$router->add('POST', '/api/meetings/{id}/end', static fn (array $p) => MeetingController::end($p));
$router->add('POST', '/api/meetings/{id}/cancel', static fn (array $p) => MeetingController::cancel($p));
$router->add('GET', '/api/meetings/{id}/participants', static fn (array $p) => MeetingController::participants($p));
$router->add('GET', '/api/meetings/{id}/lobby', static fn (array $p) => MeetingController::lobby($p));
$router->add('POST', '/api/meetings/{id}/lobby/{participantId}/admit', static fn (array $p) => MeetingController::admit($p));
$router->add('POST', '/api/meetings/{id}/lobby/{participantId}/deny', static fn (array $p) => MeetingController::deny($p));
$router->add('POST', '/api/meetings/{id}/token', static fn (array $p) => MeetingController::token($p));
$router->add('POST', '/api/meetings/{id}/realtime-token', static fn (array $p) => MeetingController::realtimeToken($p));
$router->add('GET', '/api/meetings/{id}/ics', static fn (array $p) => MeetingController::ics($p));
$router->add('GET', '/api/meetings/{id}/chat', static fn (array $p) => ChatController::index($p));
$router->add('POST', '/api/meetings/{id}/files', static fn (array $p) => FileController::uploadChat($p));
$router->add('POST', '/api/meetings/{id}/whiteboard', static fn (array $p) => FileController::whiteboard($p));
$router->add('GET', '/api/meetings/{id}/polls', static fn (array $p) => PollController::index($p));
$router->add('GET', '/api/meetings/{id}/questions', static fn (array $p) => QuestionController::index($p));
$router->add('GET', '/api/meetings/{id}/attendance', static fn (array $p) => AttendanceController::index($p));
$router->add('GET', '/api/meetings/{id}/attendance.csv', static fn (array $p) => AttendanceController::csv($p));
$router->add('GET', '/api/meetings/{id}/transcript', static fn (array $p) => AttendanceController::transcript($p));
$router->add('GET', '/api/meetings/{id}/insights', static fn (array $p) => IntelligenceController::index($p));
$router->add('GET', '/api/meetings/{id}/insights.md', static fn (array $p) => IntelligenceController::markdown($p));
$router->add('POST', '/api/meetings/{id}/insights/email', static fn (array $p) => IntelligenceController::email($p));

$router->add('GET', '/api/files/avatar/{userId}', static fn (array $p) => FileController::avatarImage($p));
$router->add('GET', '/api/files/{id}', static fn (array $p) => FileController::download($p));
$router->add('DELETE', '/api/files/{id}', static fn (array $p) => FileController::delete($p));

$router->add('POST', '/api/recordings', static fn () => RecordingController::create());
$router->add('POST', '/api/recordings/{id}/chunks', static fn (array $p) => RecordingController::chunk($p));
$router->add('POST', '/api/recordings/{id}/complete', static fn (array $p) => RecordingController::complete($p));
$router->add('GET', '/api/recordings', static fn () => RecordingController::index());
$router->add('GET', '/api/recordings/{id}/download', static fn (array $p) => RecordingController::download($p));
$router->add('DELETE', '/api/recordings/{id}', static fn (array $p) => RecordingController::delete($p));

$router->add('GET', '/api/admin/overview', static fn () => AdminController::overview());
$router->add('GET', '/api/admin/users', static fn () => AdminController::users());
$router->add('PATCH', '/api/admin/users/{id}', static fn (array $p) => AdminController::updateUser($p));
$router->add('POST', '/api/admin/users/{id}/reset-password', static fn (array $p) => AdminController::resetUserPassword($p));
$router->add('GET', '/api/admin/meetings', static fn () => AdminController::meetings());
$router->add('POST', '/api/admin/meetings/{id}/end', static fn (array $p) => AdminController::forceEnd($p));
$router->add('GET', '/api/admin/live', static fn () => AdminController::live());
$router->add('GET', '/api/admin/settings', static fn () => AdminController::settings());
$router->add('PATCH', '/api/admin/settings', static fn () => AdminController::updateSettings());
$router->add('GET', '/api/admin/audit', static fn () => AdminController::audit());
$router->add('GET', '/api/admin/outbox', static fn () => AdminController::outbox());

$router->dispatch($method, $path);
