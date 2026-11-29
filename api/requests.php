<?php
// POST  api/requests.php {pet_id, full_name, email, phone, city, home_type, has_pets, message} -> create (public)
// GET   api/requests.php?email=&reference=          -> track one request (public)
// GET   api/requests.php?status=pending|approved|rejected|all  -> list (admin)
// PATCH api/requests.php?id=3 {status:'approved'|'rejected', admin_note}           -> review (admin)
require_once __DIR__ . '/bootstrap.php';

$method = $_SERVER['REQUEST_METHOD'];

function cast_req(array $r): array {
    foreach (['id', 'pet_id', 'has_pets'] as $k) $r[$k] = (int)$r[$k];
    return $r;
}

const REQ_SELECT = 'SELECT r.*, p.name AS pet_name, p.type AS pet_type, p.photo AS pet_photo, p.city AS pet_city, p.status AS pet_status
                    FROM adoption_requests r JOIN pets p ON p.id = r.pet_id';

// ---------------- CREATE (public) ----------------
if ($method === 'POST') {
    $in = json_body();
    $petId = (int)($in['pet_id'] ?? 0);
    $email = strtolower(str_field($in, 'email', 150));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_out(['error' => 'Please enter a valid email.'], 422);
    $phone = str_field($in, 'phone', 30);
    if (!preg_match('/^[0-9+\-\s()]{7,30}$/', $phone)) json_out(['error' => 'Please enter a valid phone number.'], 422);

    $stmt = db()->prepare('SELECT status FROM pets WHERE id = ?');
    $stmt->execute([$petId]);
    $petStatus = $stmt->fetchColumn();
    if ($petStatus === false) json_out(['error' => 'Pet not found.'], 404);
    if ($petStatus !== 'available') json_out(['error' => 'Sorry, this pet has already been adopted.'], 409);

    $dup = db()->prepare("SELECT reference FROM adoption_requests WHERE pet_id = ? AND email = ? AND status = 'pending'");
    $dup->execute([$petId, $email]);
    if ($ref = $dup->fetchColumn()) {
        json_out(['error' => "You already have a pending request for this pet (reference $ref)."], 409);
    }

    // Unique human-friendly reference (no ambiguous chars)
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do {
        $ref = 'ADP-';
        for ($i = 0; $i < 6; $i++) $ref .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        $chk = db()->prepare('SELECT 1 FROM adoption_requests WHERE reference = ?');
        $chk->execute([$ref]);
    } while ($chk->fetchColumn());

    $data = [
        'reference' => $ref,
        'pet_id'    => $petId,
        'full_name' => str_field($in, 'full_name', 100),
        'email'     => $email,
        'phone'     => $phone,
        'city'      => str_field($in, 'city', 80),
        'home_type' => enum_field($in, 'home_type', ['House', 'Apartment', 'Other']),
        'has_pets'  => bool_field($in, 'has_pets'),
        'message'   => str_field($in, 'message', 2000, false),
    ];
    db()->prepare('INSERT INTO adoption_requests (reference, pet_id, full_name, email, phone, city, home_type, has_pets, message)
                   VALUES (:reference, :pet_id, :full_name, :email, :phone, :city, :home_type, :has_pets, :message)')
        ->execute($data);

    json_out(['reference' => $ref, 'status' => 'pending'], 201);
}

// ---------------- READ ----------------
if ($method === 'GET') {
    // Public tracking: needs both email + reference so people can't browse others' requests
    if (isset($_GET['reference'])) {
        $stmt = db()->prepare(REQ_SELECT . ' WHERE r.reference = ? AND r.email = ?');
        $stmt->execute([strtoupper(trim($_GET['reference'])), strtolower(trim($_GET['email'] ?? ''))]);
        $r = $stmt->fetch();
        if (!$r) json_out(['error' => 'No request found with that email and reference.'], 404);
        json_out([
            'reference'   => $r['reference'],
            'pet_name'    => $r['pet_name'],
            'pet_type'    => $r['pet_type'],
            'pet_photo'   => $r['pet_photo'],
            'pet_city'    => $r['pet_city'],
            'status'      => $r['status'],
            'admin_note'  => $r['admin_note'],
            'created_at'  => $r['created_at'],
            'reviewed_at' => $r['reviewed_at'],
        ]);
    }

    require_admin();
    $status = $_GET['status'] ?? 'pending';
    if ($status === 'all') {
        $stmt = db()->query(REQ_SELECT . " ORDER BY r.status = 'pending' DESC, r.created_at DESC");
    } else {
        enum_field(['s' => $status], 's', ['pending', 'approved', 'rejected']);
        $stmt = db()->prepare(REQ_SELECT . ' WHERE r.status = ? ORDER BY r.created_at DESC');
        $stmt->execute([$status]);
    }
    $counts = db()->query('SELECT status, COUNT(*) c FROM adoption_requests GROUP BY status')->fetchAll(PDO::FETCH_KEY_PAIR);
    json_out(['requests' => array_map('cast_req', $stmt->fetchAll()), 'counts' => array_map('intval', $counts)]);
}

// ---------------- REVIEW (admin) ----------------
if ($method === 'PATCH') {
    require_admin();
    $id = (int)($_GET['id'] ?? 0);
    $in = json_body();
    $status = enum_field($in, 'status', ['approved', 'rejected']);
    $note = str_field($in, 'admin_note', 500, false);

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT r.id, r.pet_id, r.status, p.status AS pet_status
                               FROM adoption_requests r JOIN pets p ON p.id = r.pet_id
                               WHERE r.id = ? FOR UPDATE');
        $stmt->execute([$id]);
        $req = $stmt->fetch();
        if (!$req) { $pdo->rollBack(); json_out(['error' => 'Request not found'], 404); }
        if ($req['status'] !== 'pending') { $pdo->rollBack(); json_out(['error' => 'This request was already reviewed.'], 409); }
        if ($status === 'approved' && $req['pet_status'] !== 'available') {
            $pdo->rollBack(); json_out(['error' => 'This pet has already been adopted.'], 409);
        }

        $pdo->prepare('UPDATE adoption_requests SET status = ?, admin_note = ?, reviewed_at = NOW() WHERE id = ?')
            ->execute([$status, $note, $id]);

        $autoRejected = 0;
        if ($status === 'approved') {
            $pdo->prepare("UPDATE pets SET status = 'adopted' WHERE id = ?")->execute([$req['pet_id']]);
            $rej = $pdo->prepare("UPDATE adoption_requests
                                  SET status = 'rejected', admin_note = 'This pet was adopted by another family.', reviewed_at = NOW()
                                  WHERE pet_id = ? AND status = 'pending' AND id <> ?");
            $rej->execute([$req['pet_id'], $id]);
            $autoRejected = $rej->rowCount();
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_out(['id' => $id, 'status' => $status, 'auto_rejected' => $autoRejected]);
}

json_out(['error' => 'Method not allowed'], 405);
