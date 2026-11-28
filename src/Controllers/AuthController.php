<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Csrf;
use ItaMeet\Support\Database;
use ItaMeet\Support\RateLimiter;
use ItaMeet\Support\Request;
use ItaMeet\Support\Response;
use ItaMeet\Support\Settings;
use ItaMeet\Support\Validator;

final class AuthController
{
    public static function me(): never
    {
        $user = Auth::user();
        Response::json([
            'authenticated' => $user !== null,
            'user' => $user ? Auth::publicUser($user) : null,
            'csrf' => Csrf::token(),
            'config' => ConfigController::publicConfig(),
        ]);
    }

    public static function register(): never
    {
        if (!(bool) Settings::get('allow_registration', true)) {
            throw new ApiException('registration_disabled', 'Registration is disabled. Ask an administrator for an account.', 403);
        }
        RateLimiter::hit('register', Request::ipHash(), 5, 3600);
        $email = Validator::email(Request::raw('email'));
        $displayName = Validator::string(Request::raw('display_name'), 'name', 2, 80);
        $password = Validator::password(Request::raw('password'));
        $timezone = Validator::timezone(Request::raw('timezone'));

        $pdo = Database::pdo();
        $exists = $pdo->prepare('SELECT 1 FROM users WHERE email = ? LIMIT 1');
        $exists->execute([$email]);
        if ($exists->fetchColumn()) {
            throw new ApiException('email_taken', 'An account with that email already exists.', 409, ['email' => 'taken']);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO users (email, password_hash, display_name, timezone) VALUES (?, ?, ?, ?)'
        );
        $stmt->execute([$email, password_hash($password, PASSWORD_ARGON2ID), $displayName, $timezone]);
        $userId = (int) $pdo->lastInsertId();
        $userStmt = $pdo->prepare('SELECT id, email, display_name, avatar_path, role, status, timezone, created_at, last_login_at FROM users WHERE id = ?');
        $userStmt->execute([$userId]);
        $user = $userStmt->fetch();
        Auth::login($user);
        Auth::audit($userId, 'auth.registered', 'user', $userId);
        Response::json([
            'authenticated' => true,
            'user' => Auth::publicUser($user),
            'csrf' => Csrf::token(),
            'config' => ConfigController::publicConfig(),
        ], 201);
    }

    public static function login(): never
    {
        $email = Validator::email(Request::raw('email'));
        $password = (string) (Request::raw('password') ?? '');
        RateLimiter::hit('login', Request::ipHash() . '|' . $email, 10, 900);

        $stmt = Database::pdo()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user || !password_verify($password, (string) $user['password_hash'])) {
            throw new ApiException('invalid_credentials', 'Email or password is incorrect.', 401);
        }
        if ($user['status'] !== 'active') {
            throw new ApiException('account_disabled', 'This account has been disabled.', 403);
        }
        if (password_needs_rehash((string) $user['password_hash'], PASSWORD_ARGON2ID)) {
            Database::pdo()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
                ->execute([password_hash($password, PASSWORD_ARGON2ID), (int) $user['id']]);
        }
        Auth::login($user);
        Auth::audit((int) $user['id'], 'auth.login', 'user', (int) $user['id']);
        Response::json([
            'authenticated' => true,
            'user' => Auth::publicUser($user),
            'csrf' => Csrf::token(),
            'config' => ConfigController::publicConfig(),
        ]);
    }

    public static function logout(): never
    {
        $userId = Auth::id();
        Auth::logout();
        Auth::audit($userId, 'auth.logout');
        Response::json(['ok' => true]);
    }

    public static function forgotPassword(): never
    {
        $email = Validator::email(Request::raw('email'));
        RateLimiter::hit('forgot', Request::ipHash(), 5, 3600);
        $stmt = Database::pdo()->prepare('SELECT id, display_name FROM users WHERE email = ? AND status = "active" LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        $debugUrl = null;
        if ($user) {
            $token = bin2hex(random_bytes(32));
            $pdo = Database::pdo();
            $pdo->prepare('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([(int) $user['id']]);
            $pdo->prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 1 HOUR)')
                ->execute([(int) $user['id'], hash('sha256', $token)]);
            $url = \ItaMeet\Support\Config::appUrl('reset-password?token=' . $token);
            $pdo->prepare('INSERT INTO mail_outbox (to_email, subject, body) VALUES (?, ?, ?)')
                ->execute([$email, 'Reset your ITA Meet password', "Open this link within one hour:\n\n" . $url]);
            if (\ItaMeet\Support\Config::debug()) {
                $debugUrl = $url;
            }
        }
        Response::json([
            'ok' => true,
            'message' => 'If that email exists, a reset link has been queued.',
            'debug_reset_url' => $debugUrl,
        ]);
    }

    public static function resetPassword(): never
    {
        $token = (string) (Request::raw('token') ?? '');
        $password = Validator::password(Request::raw('password'));
        if ($token === '') {
            throw new ApiException('validation_failed', 'Reset token is missing.', 422);
        }
        $pdo = Database::pdo();
        $stmt = $pdo->prepare(
            'SELECT pr.id, pr.user_id FROM password_resets pr
             WHERE pr.token_hash = ? AND pr.used_at IS NULL AND pr.expires_at > UTC_TIMESTAMP() LIMIT 1'
        );
        $stmt->execute([hash('sha256', $token)]);
        $reset = $stmt->fetch();
        if (!$reset) {
            throw new ApiException('invalid_token', 'This reset link is invalid or expired.', 400);
        }
        $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($password, PASSWORD_ARGON2ID), (int) $reset['user_id']]);
        $pdo->prepare('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE id = ?')->execute([(int) $reset['id']]);
        Auth::audit((int) $reset['user_id'], 'auth.password_reset', 'user', (int) $reset['user_id']);
        Response::json(['ok' => true, 'message' => 'Password updated. You can sign in now.']);
    }

    public static function updateProfile(): never
    {
        $user = Auth::requireUser();
        $displayName = Validator::string(Request::raw('display_name'), 'name', 2, 80);
        $timezone = Validator::timezone(Request::raw('timezone'));
        Database::pdo()->prepare('UPDATE users SET display_name = ?, timezone = ? WHERE id = ?')
            ->execute([$displayName, $timezone, (int) $user['id']]);
        Auth::forgetCache();
        $fresh = Auth::user();
        Response::json(['user' => $fresh ? Auth::publicUser($fresh) : null]);
    }
}

