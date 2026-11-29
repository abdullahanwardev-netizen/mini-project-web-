# Pawsome Home — Pet Adoption Center

HTML + Tailwind CSS + vanilla JS frontend, PHP (PDO) API, MySQL/MariaDB database.

## Structure
```
pet-adoption/
├── index.html          # Public site + admin panel (hash routes: #/, #/track, #/admin)
├── app.js              # Frontend logic (fetches the PHP API)
├── api/
│   ├── config.php      # DB credentials, upload settings  ← edit this
│   ├── bootstrap.php   # PDO connection, JSON helpers, session/auth guard
│   ├── auth.php        # Admin login / logout / session check
│   ├── pets.php        # List + filter, view, create, update, delete pets (+ photo upload)
│   └── requests.php    # Submit, track, list and approve/reject adoption requests
├── database/schema.sql # Tables + seed data (12 pets, 2 demo requests, admin user)
└── uploads/            # Uploaded pet photos (must be writable by PHP)
```

## Setup
1. **Database**: `mysql -u root -p < database/schema.sql`
2. **Config**: set `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` in `api/config.php` (or as env vars).
3. **Run**:
   - XAMPP/WAMP/Laragon: copy the folder into `htdocs/` (or `www/`) and open `http://localhost/pet-adoption/`
   - or from the project folder: `php -S localhost:8000` and open `http://localhost:8000`
   - Don't use VS Code **Live Server** (port 5500) or double-click `index.html`. They can't run PHP, so every API call fails with "Could not reach the PHP API". The app redirects those to `http://localhost/pet-adoption/`.
4. Make sure `uploads/` is writable (`chmod 755 uploads` on Linux).

Requires PHP 8.0+ with `pdo_mysql` and `fileinfo` enabled.

## Admin
Go to **Admin** in the nav. Default login: `admin` / `admin123`. **Change it before going live:**
```bash
php -r 'echo password_hash("YourNewPassword", PASSWORD_DEFAULT);'
```
```sql
UPDATE admins SET password_hash = '<paste hash>' WHERE username = 'admin';
```

## How it works
- **Listings & filters**: filtered server-side by type, age group (Baby <1y, Young 1–3y, Adult 3–8y, Senior 8y+), city, name/breed search, and availability.
- **Adoption request**: validated on both sides. Duplicate pending requests from the same email for the same pet are blocked. The applicant gets a reference code (e.g. `ADP-7K3QX9`).
- **Tracking**: applicants check status with their email + reference, so nobody can look up someone else's request.
- **Approval**: runs inside a transaction. Approving marks the pet as adopted and auto-rejects the other pending requests for that pet, with a note.
- **Security**: prepared statements throughout, `password_hash` / `password_verify`, session regeneration on login, HttpOnly + SameSite=Strict cookies, upload MIME checks with randomized filenames, and HTML escaping on every rendered value.

## API quick reference
| Method | Endpoint | Auth |
|---|---|---|
| GET | `api/pets.php?type=&age=&city=&q=&available=1` | public |
| GET | `api/pets.php?id=5` / `?meta=1` | public |
| POST | `api/pets.php` (multipart) / `api/pets.php?id=5` to update | admin |
| DELETE | `api/pets.php?id=5` | admin |
| POST | `api/requests.php` (JSON) | public |
| GET | `api/requests.php?email=&reference=` | public |
| GET | `api/requests.php?status=pending\|approved\|rejected\|all` | admin |
| PATCH | `api/requests.php?id=3` `{status, admin_note}` | admin |
| GET/POST | `api/auth.php` `{action: login\|logout}` | — |

## Production notes
- Tailwind is loaded from the Play CDN, which is fine for development. For production, build a CSS file with the Tailwind CLI.
- Serve over HTTPS so the session cookie is sent with the `secure` flag.
