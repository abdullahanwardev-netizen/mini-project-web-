<?php
// Shared helpers: DB connection, JSON responses, sessions, auth guard.
require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'httponly' => true,
    'samesite' => 'Strict',
    'secure'   => !empty($_SERVER['HTTPS']),
]);
session_start();

set_exception_handler(function (Throwable $e) {
    error_log($e);
    json_out(['error' => 'Server error. Please try again.'], 500);
});

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
    return $pdo;
}

function json_out($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function json_body(): array {
    $data = json_decode(file_get_contents('php://input'), true);
    return is_array($data) ? $data : [];
}

function is_admin(): bool {
    return !empty($_SESSION['admin_id']);
}

function require_admin(): void {
    if (!is_admin()) json_out(['error' => 'Unauthorized'], 401);
}

function str_field(array $src, string $key, int $max, bool $required = true): string {
    $v = trim((string)($src[$key] ?? ''));
    if ($required && $v === '') json_out(['error' => "Field '$key' is required."], 422);
    if (mb_strlen($v) > $max) json_out(['error' => "Field '$key' is too long."], 422);
    return $v;
}

function enum_field(array $src, string $key, array $allowed): string {
    $v = (string)($src[$key] ?? '');
    if (!in_array($v, $allowed, true)) json_out(['error' => "Invalid value for '$key'."], 422);
    return $v;
}

function bool_field(array $src, string $key): int {
    $v = $src[$key] ?? 0;
    return ($v === true || $v === 1 || $v === '1' || $v === 'true' || $v === 'on') ? 1 : 0;
}
