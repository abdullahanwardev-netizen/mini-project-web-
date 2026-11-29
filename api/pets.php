<?php
// GET    api/pets.php?type=&age=&city=&q=&available=1   -> list (public)
// GET    api/pets.php?id=5                              -> single pet (public)
// GET    api/pets.php?meta=1                            -> cities, types, stats (public)
// POST   api/pets.php            (multipart form)       -> create (admin)
// POST   api/pets.php?id=5       (multipart form)       -> update (admin)
// DELETE api/pets.php?id=5                              -> delete (admin)
require_once __DIR__ . '/bootstrap.php';

const PET_TYPES = ['Dog', 'Cat', 'Rabbit', 'Bird', 'Other'];
const AGE_GROUPS = [
    'baby'   => [0, 11],
    'young'  => [12, 35],
    'adult'  => [36, 95],
    'senior' => [96, 1000],
];

$method = $_SERVER['REQUEST_METHOD'];
$id = isset($_GET['id']) ? (int)$_GET['id'] : 0;

function cast_pet(array $p): array {
    foreach (['id', 'age_months', 'vaccinated', 'neutered', 'good_with_kids'] as $k) $p[$k] = (int)$p[$k];
    if (isset($p['pending_requests'])) $p['pending_requests'] = (int)$p['pending_requests'];
    if (isset($p['total_requests']))   $p['total_requests']   = (int)$p['total_requests'];
    return $p;
}

// ---------------- READ ----------------
if ($method === 'GET') {
    if (isset($_GET['meta'])) {
        $cities = db()->query('SELECT DISTINCT city FROM pets ORDER BY city')->fetchAll(PDO::FETCH_COLUMN);
        $stats = db()->query("SELECT
                SUM(status='available') AS available,
                SUM(status='adopted')   AS adopted,
                COUNT(DISTINCT city)    AS cities
            FROM pets")->fetch();
        json_out(['types' => PET_TYPES, 'cities' => $cities, 'stats' => array_map('intval', $stats)]);
    }

    $countCols = "(SELECT COUNT(*) FROM adoption_requests r WHERE r.pet_id = p.id AND r.status = 'pending') AS pending_requests,
                  (SELECT COUNT(*) FROM adoption_requests r WHERE r.pet_id = p.id) AS total_requests";
    $cols = is_admin() ? "p.*, $countCols" : 'p.*';

    if ($id) {
        $stmt = db()->prepare("SELECT $cols FROM pets p WHERE p.id = ?");
        $stmt->execute([$id]);
        $pet = $stmt->fetch();
        $pet ? json_out(cast_pet($pet)) : json_out(['error' => 'Pet not found'], 404);
    }

    $where = [];
    $params = [];
    if (!empty($_GET['type']) && in_array($_GET['type'], PET_TYPES, true)) {
        $where[] = 'p.type = ?';
        $params[] = $_GET['type'];
    }
    if (!empty($_GET['age']) && isset(AGE_GROUPS[$_GET['age']])) {
        $where[] = 'p.age_months BETWEEN ? AND ?';
        array_push($params, ...AGE_GROUPS[$_GET['age']]);
    }
    if (!empty($_GET['city'])) {
        $where[] = 'p.city = ?';
        $params[] = $_GET['city'];
    }
    if (!empty($_GET['q'])) {
        $where[] = '(p.name LIKE ? OR p.breed LIKE ?)';
        $like = '%' . addcslashes($_GET['q'], '%_\\') . '%';
        array_push($params, $like, $like);
    }
    if (!empty($_GET['available'])) {
        $where[] = "p.status = 'available'";
    }

    $sql = "SELECT $cols FROM pets p" . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
         . " ORDER BY p.status = 'adopted', p.created_at DESC, p.id DESC";
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    json_out(array_map('cast_pet', $stmt->fetchAll()));
}

// ---------------- CREATE / UPDATE ----------------
if ($method === 'POST') {
    require_admin();
    $in = $_POST;

    $data = [
        'name'           => str_field($in, 'name', 80),
        'type'           => enum_field($in, 'type', PET_TYPES),
        'breed'          => str_field($in, 'breed', 100, false),
        'age_months'     => (int)($in['age_months'] ?? -1),
        'gender'         => enum_field($in, 'gender', ['Male', 'Female']),
        'size'           => enum_field($in, 'size', ['Small', 'Medium', 'Large']),
        'city'           => str_field($in, 'city', 80),
        'description'    => str_field($in, 'description', 2000, false),
        'vaccinated'     => bool_field($in, 'vaccinated'),
        'neutered'       => bool_field($in, 'neutered'),
        'good_with_kids' => bool_field($in, 'good_with_kids'),
        'status'         => enum_field($in, 'status', ['available', 'adopted']),
    ];
    if ($data['age_months'] < 0 || $data['age_months'] > 400) json_out(['error' => 'Age must be between 0 and 400 months.'], 422);

    // Photo: uploaded file takes priority, then URL field.
    $photo = null;
    if (!empty($_FILES['photo_file']) && $_FILES['photo_file']['error'] !== UPLOAD_ERR_NO_FILE) {
        $f = $_FILES['photo_file'];
        if ($f['error'] !== UPLOAD_ERR_OK) json_out(['error' => 'Photo upload failed.'], 422);
        if ($f['size'] > MAX_UPLOAD_BYTES) json_out(['error' => 'Photo must be under 3 MB.'], 422);
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'][$mime] ?? null;
        if (!$ext) json_out(['error' => 'Photo must be JPG, PNG, WEBP or GIF.'], 422);
        if (!is_dir(UPLOAD_DIR)) mkdir(UPLOAD_DIR, 0755, true);
        $fname = bin2hex(random_bytes(8)) . '.' . $ext;
        if (!move_uploaded_file($f['tmp_name'], UPLOAD_DIR . $fname)) json_out(['error' => 'Could not save photo.'], 500);
        $photo = UPLOAD_URL . $fname;
    } elseif (isset($in['photo_url']) && trim($in['photo_url']) !== '') {
        $url = trim($in['photo_url']);
        $isLocal = str_starts_with($url, UPLOAD_URL);
        if (!$isLocal && !filter_var($url, FILTER_VALIDATE_URL)) json_out(['error' => 'Photo URL is not valid.'], 422);
        if (!$isLocal && !preg_match('#^https?://#i', $url)) json_out(['error' => 'Photo URL must start with http(s).'], 422);
        $photo = mb_substr($url, 0, 500);
    }

    if ($id) {
        $exists = db()->prepare('SELECT photo FROM pets WHERE id = ?');
        $exists->execute([$id]);
        $old = $exists->fetchColumn();
        if ($old === false) json_out(['error' => 'Pet not found'], 404);
        if ($photo !== null) $data['photo'] = $photo;

        $set = implode(', ', array_map(fn($k) => "$k = :$k", array_keys($data)));
        $data['id'] = $id;
        db()->prepare("UPDATE pets SET $set WHERE id = :id")->execute($data);

        // Remove the replaced uploaded file
        if ($photo !== null && $old && $old !== $photo && str_starts_with($old, UPLOAD_URL)) {
            @unlink(UPLOAD_DIR . basename($old));
        }
    } else {
        $data['photo'] = $photo ?? '';
        $cols = implode(', ', array_keys($data));
        $vals = implode(', ', array_map(fn($k) => ":$k", array_keys($data)));
        db()->prepare("INSERT INTO pets ($cols) VALUES ($vals)")->execute($data);
        $id = (int)db()->lastInsertId();
    }

    $stmt = db()->prepare('SELECT * FROM pets WHERE id = ?');
    $stmt->execute([$id]);
    json_out(cast_pet($stmt->fetch()), 200);
}

// ---------------- DELETE ----------------
if ($method === 'DELETE') {
    require_admin();
    if (!$id) json_out(['error' => 'Missing id'], 400);
    $stmt = db()->prepare('SELECT photo FROM pets WHERE id = ?');
    $stmt->execute([$id]);
    $photo = $stmt->fetchColumn();
    if ($photo === false) json_out(['error' => 'Pet not found'], 404);

    db()->prepare('DELETE FROM pets WHERE id = ?')->execute([$id]); // requests cascade
    if ($photo && str_starts_with($photo, UPLOAD_URL)) @unlink(UPLOAD_DIR . basename($photo));
    json_out(['deleted' => $id]);
}

json_out(['error' => 'Method not allowed'], 405);
