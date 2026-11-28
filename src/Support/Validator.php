<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Validator
{
    public static function string(mixed $value, string $field, int $min, int $max): string
    {
        $text = is_scalar($value) ? trim((string) $value) : '';
        $length = function_exists('mb_strlen') ? mb_strlen($text) : strlen($text);
        if ($length < $min) {
            throw new ApiException('validation_failed', ucfirst($field) . ' is required.', 422, [$field => 'too_short']);
        }
        if ($length > $max) {
            throw new ApiException('validation_failed', ucfirst($field) . ' is too long.', 422, [$field => 'too_long']);
        }
        return $text;
    }

    public static function email(mixed $value): string
    {
        $email = strtolower(self::string($value, 'email', 3, 190));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new ApiException('validation_failed', 'Enter a valid email address.', 422, ['email' => 'invalid']);
        }
        return $email;
    }

    public static function password(mixed $value): string
    {
        $password = is_string($value) ? $value : '';
        if (strlen($password) < 8) {
            throw new ApiException('validation_failed', 'Password must be at least 8 characters.', 422, ['password' => 'too_short']);
        }
        if (strlen($password) > 200) {
            throw new ApiException('validation_failed', 'Password is too long.', 422, ['password' => 'too_long']);
        }
        return $password;
    }

    public static function int(mixed $value, string $field, int $min, int $max, int $default): int
    {
        if ($value === null || $value === '') {
            return $default;
        }
        if (!is_numeric($value)) {
            throw new ApiException('validation_failed', ucfirst($field) . ' must be a number.', 422, [$field => 'invalid']);
        }
        $int = (int) $value;
        if ($int < $min || $int > $max) {
            throw new ApiException('validation_failed', ucfirst($field) . ' is out of range.', 422, [$field => 'out_of_range']);
        }
        return $int;
    }

    public static function timezone(mixed $value): string
    {
        $tz = is_string($value) && $value !== '' ? $value : 'UTC';
        if (!in_array($tz, timezone_identifiers_list(), true)) {
            return 'UTC';
        }
        return $tz;
    }

    public static function dateTime(mixed $value, string $field = 'date'): string
    {
        $text = is_string($value) ? trim($value) : '';
        if ($text === '') {
            throw new ApiException('validation_failed', ucfirst($field) . ' is required.', 422, [$field => 'required']);
        }
        try {
            $date = new \DateTimeImmutable($text);
        } catch (\Throwable) {
            throw new ApiException('validation_failed', ucfirst($field) . ' is not a valid date.', 422, [$field => 'invalid']);
        }
        return $date->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
}
