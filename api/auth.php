<?php
// GET  api/auth.php                  -> { admin: bool, username }
// POST api/auth.php {action:'login', username, password}
// POST api/auth.php {action:'logout'}
require_once __DIR__ . '/bootstrap.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    json_out(['admin' => is_admin(), 'username' => $_SESSION['admin_user'] ?? null]);
}

if ($method === 'POST') {
    $body = json_body();
    $action = $body['action'] ?? '';

    if ($action === 'login') {
        $username = trim((string)($body['username'] ?? ''));
        $password = (string)($body['password'] ?? '');

        $stmt = db()->prepare('SELECT id, username, password_hash FROM admins WHERE username = ?');
        $stmt->execute([$username]);
        $admin = $stmt->fetch();

        if (!$admin || !password_verify($password, $admin['password_hash'])) {
            usleep(400000); // slow down brute force a little
            json_out(['error' => 'Invalid username or password.'], 401);
        }
        session_regenerate_id(true);
        $_SESSION['admin_id']   = (int)$admin['id'];
        $_SESSION['admin_user'] = $admin['username'];
        json_out(['admin' => true, 'username' => $admin['username']]);
    }

    if ($action === 'logout') {
        $_SESSION = [];
        session_destroy();
        json_out(['admin' => false]);
    }
}

json_out(['error' => 'Bad request'], 400);
