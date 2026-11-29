-- =========================================================
--  Pawsome Home — Pet Adoption Center
--  MySQL 5.7+/8.0 or MariaDB 10.3+
--  Import:  mysql -u root -p < database/schema.sql
-- =========================================================

CREATE DATABASE IF NOT EXISTS pet_adoption
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE pet_adoption;

DROP TABLE IF EXISTS adoption_requests;
DROP TABLE IF EXISTS pets;
DROP TABLE IF EXISTS admins;

-- ---------- Admin users ----------
CREATE TABLE admins (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------- Pets ----------
CREATE TABLE pets (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(80)  NOT NULL,
  type           ENUM('Dog','Cat','Rabbit','Bird','Other') NOT NULL,
  breed          VARCHAR(100) NOT NULL DEFAULT '',
  age_months     SMALLINT UNSIGNED NOT NULL,
  gender         ENUM('Male','Female') NOT NULL,
  size           ENUM('Small','Medium','Large') NOT NULL DEFAULT 'Medium',
  city           VARCHAR(80)  NOT NULL,
  photo          VARCHAR(500) NOT NULL DEFAULT '',
  description    TEXT,
  vaccinated     TINYINT(1) NOT NULL DEFAULT 0,
  neutered       TINYINT(1) NOT NULL DEFAULT 0,
  good_with_kids TINYINT(1) NOT NULL DEFAULT 0,
  status         ENUM('available','adopted') NOT NULL DEFAULT 'available',
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_filters (status, type, city),
  INDEX idx_age (age_months)
) ENGINE=InnoDB;

-- ---------- Adoption requests ----------
CREATE TABLE adoption_requests (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference   CHAR(10)     NOT NULL UNIQUE,          -- e.g. ADP-7K3QX9 shown to applicant
  pet_id      INT UNSIGNED NOT NULL,
  full_name   VARCHAR(100) NOT NULL,
  email       VARCHAR(150) NOT NULL,
  phone       VARCHAR(30)  NOT NULL,
  city        VARCHAR(80)  NOT NULL,
  home_type   ENUM('House','Apartment','Other') NOT NULL,
  has_pets    TINYINT(1) NOT NULL DEFAULT 0,
  message     TEXT,
  status      ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  admin_note  VARCHAR(500) NOT NULL DEFAULT '',
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP NULL DEFAULT NULL,
  CONSTRAINT fk_req_pet FOREIGN KEY (pet_id) REFERENCES pets(id) ON DELETE CASCADE,
  INDEX idx_status (status),
  INDEX idx_email (email)
) ENGINE=InnoDB;

-- ---------- Seed data ----------
-- Default admin: username "admin", password "admin123"  (CHANGE THIS in production)
INSERT INTO admins (username, password_hash) VALUES
('admin', '$2y$10$KN19bR/1N//IIDrvdgsDl.e1lile/2Xy2h9W0cya7AfG0JSgOGt3.');

INSERT INTO pets (name, type, breed, age_months, gender, size, city, photo, description, vaccinated, neutered, good_with_kids) VALUES
('Biscuit', 'Dog', 'Golden Retriever', 8,  'Male',   'Large',  'Austin',   'https://images.unsplash.com/photo-1552053831-71594a27632d?w=800&q=80&auto=format&fit=crop', 'A goofy, sunshine-filled puppy who loves fetch, belly rubs and anyone holding a snack.', 1, 0, 1),
('Luna',    'Cat', 'Domestic Shorthair', 30, 'Female', 'Small', 'Denver',   'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=800&q=80&auto=format&fit=crop', 'Calm and curious. Luna enjoys window-watching and will happily curl up on your lap in the evenings.', 1, 1, 1),
('Max',     'Dog', 'Labrador Mix', 48, 'Male',   'Large',  'Seattle',  'https://images.unsplash.com/photo-1587300003388-59208cc962cb?w=800&q=80&auto=format&fit=crop', 'House-trained, leash-trained and a great hiking buddy. Max is gentle with kids and other dogs.', 1, 1, 1),
('Mochi',   'Cat', 'Tabby', 4,  'Female', 'Small',  'Austin',   'https://images.unsplash.com/photo-1574158622682-e40e69881006?w=800&q=80&auto=format&fit=crop', 'A tiny bundle of chaos. Loves feather toys and will need a playful home.', 1, 0, 1),
('Rocky',   'Dog', 'French Bulldog', 72, 'Male',  'Small',  'Chicago',  'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=800&q=80&auto=format&fit=crop', 'A snoring, snuggly couch potato. Perfect for apartment life and short walks.', 1, 1, 0),
('Clover',  'Rabbit', 'Holland Lop', 14, 'Female', 'Small', 'Portland', 'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?w=800&q=80&auto=format&fit=crop', 'Soft, gentle and litter-trained. Clover loves fresh greens and quiet company.', 1, 1, 1),
('Kiwi',    'Bird', 'Green-cheeked Conure', 24, 'Male', 'Small', 'Denver',  'https://images.unsplash.com/photo-1552728089-57bdde30beb3?w=800&q=80&auto=format&fit=crop', 'Chatty and affectionate. Kiwi knows a few whistles and loves riding on shoulders.', 0, 0, 1),
('Shadow',  'Cat', 'Black Domestic', 110, 'Male', 'Medium', 'Seattle',  'https://images.unsplash.com/photo-1495360010541-f48722b34f7d?w=800&q=80&auto=format&fit=crop', 'A dignified senior gentleman looking for a peaceful home to retire in.', 1, 1, 1),
('Daisy',   'Dog', 'Beagle', 20, 'Female', 'Medium', 'Portland', 'https://images.unsplash.com/photo-1561037404-61cd46aa615b?w=800&q=80&auto=format&fit=crop', 'Nose-first explorer with a happy howl. Needs a securely fenced yard.', 1, 1, 1),
('Ginger',  'Cat', 'Orange Tabby', 60, 'Female', 'Medium', 'Chicago', 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?w=800&q=80&auto=format&fit=crop', 'Independent but sweet. Ginger prefers to be the only pet in the house.', 1, 1, 0),
('Bruno',   'Dog', 'German Shepherd Mix', 100, 'Male', 'Large', 'Austin', 'https://images.unsplash.com/photo-1589941013453-ec89f33b5e95?w=800&q=80&auto=format&fit=crop', 'Loyal, calm senior who still enjoys a slow walk around the block.', 1, 1, 1),
('Pepper',  'Rabbit', 'Mini Rex', 6, 'Male', 'Small', 'Chicago', 'https://images.unsplash.com/photo-1535241749838-299277b6305f?w=800&q=80&auto=format&fit=crop', 'Velvety coat and endlessly curious. Pepper does happy binkies when excited.', 0, 0, 1);

INSERT INTO adoption_requests (reference, pet_id, full_name, email, phone, city, home_type, has_pets, message) VALUES
('ADP-DEMO01', 1, 'Sarah Johnson', 'sarah@example.com', '555-201-3344', 'Austin', 'House', 1, 'We have a big fenced yard and a friendly 5-year-old lab who would love a brother.'),
('ADP-DEMO02', 2, 'Mark Lee', 'mark@example.com', '555-889-1200', 'Denver', 'Apartment', 0, 'I work from home and have been wanting a calm cat companion.');
