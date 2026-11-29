<?php
// ---------------------------------------------------------
//  Database + app configuration. Edit these for your server.
// ---------------------------------------------------------
define('DB_HOST', getenv('DB_HOST') ?: '127.0.0.1');
define('DB_NAME', getenv('DB_NAME') ?: 'pet_adoption');
define('DB_USER', getenv('DB_USER') ?: 'root');
define('DB_PASS', getenv('DB_PASS') !== false ? getenv('DB_PASS') : '');

define('UPLOAD_DIR', __DIR__ . '/../uploads/');
define('UPLOAD_URL', 'uploads/');            // relative to index.html
define('MAX_UPLOAD_BYTES', 3 * 1024 * 1024); // 3 MB
