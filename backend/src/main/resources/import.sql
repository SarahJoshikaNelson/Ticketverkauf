-- Seed data for the in-memory H2 database. Hibernate runs this script after creating the schema,
-- and POST /api/demo/reset truncates all tables and runs it again.
-- Seed rows use ids below 1000; identity columns are restarted at 1000 at the end of the script.

-- Ticket categories: a standard ticket (admission without a seat) and the seat upgrade
INSERT INTO ticket_category (id, type, name, price, quota) VALUES (1, 'STANDING', 'Standard-Ticket', 35.00, 600);
INSERT INTO ticket_category (id, type, name, price, quota) VALUES (2, 'SEATED', 'Sitzplatz-Ticket', 45.00, 96);

-- Halls with 4 tables of 8 seats each (96 seats)
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (1, 0, 'Festsaal', 1);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (2, 0, 'Festsaal', 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (3, 0, 'Festsaal', 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (4, 0, 'Festsaal', 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (5, 1, 'Spiegelsaal', 1);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (6, 1, 'Spiegelsaal', 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (7, 1, 'Spiegelsaal', 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (8, 1, 'Spiegelsaal', 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (9, 2, 'Gartensaal', 1);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (10, 2, 'Gartensaal', 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (11, 2, 'Gartensaal', 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number) VALUES (12, 2, 'Gartensaal', 4);

-- Committee accounts for the admin area (the admin endpoints are not protected yet)
INSERT INTO app_user (id, email, name, role, graduating_class, last_login_at) VALUES (1, 'ballkomitee@htl-leonding.ac.at', 'Ballkomitee (Demo)', 'ADMIN', FALSE, NULL);
INSERT INTO app_user (id, email, name, role, graduating_class, last_login_at) VALUES (2, 'finanzteam@htl-leonding.ac.at', 'Finanzteam (Demo)', 'ADMIN', FALSE, NULL);

-- The 18 sample bookings of the prototype (ids, seats, statuses and dates are unchanged)
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (1, 'DEMO-001', 'Alex M.', 'beispiel1@example.invalid', 'STUDENT', 2, 2, 90.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-20 10:00:00+01:00', TRUE, FALSE, 'BALL-2026-00001');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (2, 'DEMO-002', 'Lena S.', 'beispiel2@example.invalid', 'GUEST', 1, 2, 70.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-20 11:00:00+01:00', TRUE, FALSE, 'BALL-2026-00002');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (3, 'DEMO-003', 'Noah W.', 'beispiel3@example.invalid', 'STUDENT', 1, 3, 105.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-20 12:00:00+01:00', TRUE, FALSE, 'BALL-2026-00003');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (4, 'DEMO-004', 'Mia H.', 'beispiel4@example.invalid', 'GUEST', 2, 2, 90.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-21 13:00:00+01:00', TRUE, FALSE, 'BALL-2026-00004');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (5, 'DEMO-005', 'Paul F.', 'beispiel5@example.invalid', 'STUDENT', 1, 1, 35.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-21 14:00:00+01:00', TRUE, FALSE, 'BALL-2026-00005');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (6, 'DEMO-006', 'Emma K.', 'beispiel6@example.invalid', 'GUEST', 1, 2, 70.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-21 15:00:00+01:00', TRUE, FALSE, 'BALL-2026-00006');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (7, 'DEMO-007', 'Luca B.', 'beispiel7@example.invalid', 'STUDENT', 2, 2, 90.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-22 16:00:00+01:00', TRUE, FALSE, 'BALL-2026-00007');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (8, 'DEMO-008', 'Anna R.', 'beispiel8@example.invalid', 'GUEST', 1, 4, 140.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-22 17:00:00+01:00', TRUE, FALSE, 'BALL-2026-00008');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (9, 'DEMO-009', 'Elias T.', 'beispiel9@example.invalid', 'STUDENT', 1, 1, 35.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-22 18:00:00+01:00', TRUE, FALSE, 'BALL-2026-00009');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (10, 'DEMO-010', 'Sophie L.', 'beispiel10@example.invalid', 'GUEST', 2, 2, 90.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-23 10:00:00+01:00', TRUE, FALSE, 'BALL-2026-00010');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (11, 'DEMO-011', 'Ben D.', 'beispiel11@example.invalid', 'STUDENT', 1, 3, 105.00, 'PAID', TIMESTAMP WITH TIME ZONE '2026-11-23 11:00:00+01:00', TRUE, FALSE, 'BALL-2026-00011');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (12, 'DEMO-012', 'Marie G.', 'beispiel12@example.invalid', 'GUEST', 1, 4, 140.00, 'PAYMENT', TIMESTAMP WITH TIME ZONE '2026-11-23 12:00:00+01:00', TRUE, FALSE, 'BALL-2026-00012');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (13, 'DEMO-013', 'Theo P.', 'beispiel13@example.invalid', 'STUDENT', 2, 2, 90.00, 'PAYMENT', TIMESTAMP WITH TIME ZONE '2026-11-24 13:00:00+01:00', TRUE, FALSE, 'BALL-2026-00013');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (14, 'DEMO-014', 'Laura N.', 'beispiel14@example.invalid', 'GUEST', 1, 2, 70.00, 'PAYMENT', TIMESTAMP WITH TIME ZONE '2026-11-24 14:00:00+01:00', TRUE, FALSE, 'BALL-2026-00014');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (15, 'DEMO-015', 'Felix A.', 'beispiel15@example.invalid', 'STUDENT', 1, 3, 105.00, 'PAYMENT', TIMESTAMP WITH TIME ZONE '2026-11-24 15:00:00+01:00', TRUE, FALSE, 'BALL-2026-00015');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (16, 'DEMO-016', 'Hannah C.', 'beispiel16@example.invalid', 'GUEST', 2, 2, 90.00, 'PAYMENT', TIMESTAMP WITH TIME ZONE '2026-11-25 16:00:00+01:00', TRUE, FALSE, 'BALL-2026-00016');
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (17, 'DEMO-017', 'Leo V.', 'beispiel17@example.invalid', 'STUDENT', 1, 1, 35.00, 'EMAIL', TIMESTAMP WITH TIME ZONE '2026-11-25 17:00:00+01:00', TRUE, FALSE, NULL);
INSERT INTO ticket_order (id, code, name, email, mode, category_id, qty, amount, status, created_at, seed, hold_expired, payment_reference) VALUES (18, 'DEMO-018', 'Clara Z.', 'beispiel18@example.invalid', 'GUEST', 1, 2, 70.00, 'EMAIL', TIMESTAMP WITH TIME ZONE '2026-11-25 18:00:00+01:00', TRUE, FALSE, NULL);

-- Seats: FREE, except those of the seated sample bookings (all confirmed, so BOOKED).
-- Inserted after the orders because booked seats reference their order.
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (1, 1, 1, 'BOOKED', NULL, 1, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (2, 1, 2, 'BOOKED', NULL, 1, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (3, 1, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (4, 1, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (5, 1, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (6, 1, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (7, 1, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (8, 1, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (9, 2, 1, 'BOOKED', NULL, 4, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (10, 2, 2, 'BOOKED', NULL, 4, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (11, 2, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (12, 2, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (13, 2, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (14, 2, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (15, 2, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (16, 2, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (17, 3, 1, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (18, 3, 2, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (19, 3, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (20, 3, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (21, 3, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (22, 3, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (23, 3, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (24, 3, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (25, 4, 1, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (26, 4, 2, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (27, 4, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (28, 4, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (29, 4, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (30, 4, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (31, 4, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (32, 4, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (33, 5, 1, 'BOOKED', NULL, 7, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (34, 5, 2, 'BOOKED', NULL, 7, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (35, 5, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (36, 5, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (37, 5, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (38, 5, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (39, 5, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (40, 5, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (41, 6, 1, 'BOOKED', NULL, 10, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (42, 6, 2, 'BOOKED', NULL, 10, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (43, 6, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (44, 6, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (45, 6, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (46, 6, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (47, 6, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (48, 6, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (49, 7, 1, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (50, 7, 2, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (51, 7, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (52, 7, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (53, 7, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (54, 7, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (55, 7, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (56, 7, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (57, 8, 1, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (58, 8, 2, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (59, 8, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (60, 8, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (61, 8, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (62, 8, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (63, 8, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (64, 8, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (65, 9, 1, 'BOOKED', NULL, 13, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (66, 9, 2, 'BOOKED', NULL, 13, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (67, 9, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (68, 9, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (69, 9, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (70, 9, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (71, 9, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (72, 9, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (73, 10, 1, 'BOOKED', NULL, 16, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (74, 10, 2, 'BOOKED', NULL, 16, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (75, 10, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (76, 10, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (77, 10, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (78, 10, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (79, 10, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (80, 10, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (81, 11, 1, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (82, 11, 2, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (83, 11, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (84, 11, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (85, 11, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (86, 11, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (87, 11, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (88, 11, 8, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (89, 12, 1, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (90, 12, 2, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (91, 12, 3, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (92, 12, 4, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (93, 12, 5, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (94, 12, 6, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (95, 12, 7, 'FREE', NULL, NULL, 0);
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) VALUES (96, 12, 8, 'FREE', NULL, NULL, 0);

INSERT INTO order_seat (order_id, seat_id) VALUES (1, 1);
INSERT INTO order_seat (order_id, seat_id) VALUES (1, 2);
INSERT INTO order_seat (order_id, seat_id) VALUES (4, 9);
INSERT INTO order_seat (order_id, seat_id) VALUES (4, 10);
INSERT INTO order_seat (order_id, seat_id) VALUES (7, 33);
INSERT INTO order_seat (order_id, seat_id) VALUES (7, 34);
INSERT INTO order_seat (order_id, seat_id) VALUES (10, 41);
INSERT INTO order_seat (order_id, seat_id) VALUES (10, 42);
INSERT INTO order_seat (order_id, seat_id) VALUES (13, 65);
INSERT INTO order_seat (order_id, seat_id) VALUES (13, 66);
INSERT INTO order_seat (order_id, seat_id) VALUES (16, 73);
INSERT INTO order_seat (order_id, seat_id) VALUES (16, 74);

-- Generated ids start above the seed rows
ALTER TABLE ticket_category ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE ball_table ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE seat ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE app_user ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE ticket_order ALTER COLUMN id RESTART WITH 1000;
