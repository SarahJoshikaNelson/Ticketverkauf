-- Base data (prices, halls, seats, committee accounts). Hibernate runs this script after creating
-- the schema. There are no sample bookings: only real orders appear in the system.
-- Seed rows use ids below 1000 (seats below 2000); identity columns are restarted above them at the end.

-- Ticket categories: a standard ticket (admission without a seat) and the seat upgrade
INSERT INTO ticket_category (id, type, name, price, quota) VALUES (1, 'STANDING', 'Standard-Ticket', 35.00, 1104);
INSERT INTO ticket_category (id, type, name, price, quota) VALUES (2, 'SEATED', 'Sitzplatz-Ticket', 45.00, 802);

-- Halls and tables from the Palais seat plans (Sitzpläne.pdf, Ballbestuhlung PDFs): 834 seats,
-- 802 for sale; only rooms with ball tables. table_number is the venue's number (Parksaal:
-- placeholders 150–169, issue #38). Seats per side are numbered clockwise from the top-left;
-- pos_x/pos_y is the centre in seat widths. Guests book a number of seats per table.
-- The teachers' table in the Bildersaal is not sold and has no seat rows.
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (1, 0, 'Bildersaal', 1, 'Lehrertisch', FALSE, 24.2, 26.6, 0, 1, 15, 1, 15);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (2, 0, 'Bildersaal', 2, NULL, TRUE, 30.2, 13.5, 0, 4, 2, 4, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (3, 0, 'Bildersaal', 3, NULL, TRUE, 38.8, 13.5, 0, 4, 2, 4, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (4, 0, 'Bildersaal', 4, NULL, TRUE, 47.4, 13.5, 0, 4, 2, 4, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (5, 0, 'Bildersaal', 5, NULL, TRUE, 55.6, 15, 0, 2, 0, 2, 0);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (6, 0, 'Bildersaal', 6, NULL, TRUE, 48.3, 19.2, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (7, 0, 'Bildersaal', 7, NULL, TRUE, 42.6, 19.2, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (8, 0, 'Bildersaal', 8, NULL, TRUE, 36.8, 19.2, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (9, 0, 'Bildersaal', 9, NULL, TRUE, 31.2, 19.2, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (10, 0, 'Bildersaal', 10, NULL, TRUE, 31.2, 24.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (11, 0, 'Bildersaal', 11, NULL, TRUE, 36.8, 24.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (12, 0, 'Bildersaal', 12, NULL, TRUE, 42.6, 24.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (13, 0, 'Bildersaal', 13, NULL, TRUE, 48.3, 24.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (14, 0, 'Bildersaal', 14, NULL, TRUE, 55.7, 21.3, 0, 2, 0, 2, 0);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (15, 0, 'Bildersaal', 15, NULL, TRUE, 48.3, 30, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (16, 0, 'Bildersaal', 16, NULL, TRUE, 42.6, 30, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (17, 0, 'Bildersaal', 17, NULL, TRUE, 36.8, 30, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (18, 0, 'Bildersaal', 18, NULL, TRUE, 31.2, 30, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (19, 0, 'Bildersaal', 19, NULL, TRUE, 31.2, 35.4, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (20, 0, 'Bildersaal', 20, NULL, TRUE, 36.8, 35.4, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (21, 0, 'Bildersaal', 21, NULL, TRUE, 42.6, 35.4, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (22, 0, 'Bildersaal', 22, NULL, TRUE, 48.3, 35.4, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (23, 0, 'Bildersaal', 23, NULL, TRUE, 55.4, 33.1, 0, 2, 0, 2, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (24, 0, 'Bildersaal', 24, NULL, TRUE, 54, 42, 0, 2, 2, 0, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (25, 0, 'Bildersaal', 25, NULL, TRUE, 47.4, 41.2, 0, 4, 2, 4, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (26, 0, 'Bildersaal', 26, NULL, TRUE, 38.8, 41.2, 0, 4, 2, 4, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (27, 0, 'Bildersaal', 27, NULL, TRUE, 30.2, 41.2, 0, 4, 2, 4, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (28, 1, 'Parksaal', 150, NULL, TRUE, 67.4, 19.9, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (29, 1, 'Parksaal', 151, NULL, TRUE, 75, 18.7, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (30, 1, 'Parksaal', 152, NULL, TRUE, 82.4, 18.7, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (31, 1, 'Parksaal', 153, NULL, TRUE, 90.4, 19.9, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (32, 1, 'Parksaal', 154, NULL, TRUE, 75, 25.7, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (33, 1, 'Parksaal', 155, NULL, TRUE, 82.4, 25.7, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (34, 1, 'Parksaal', 156, NULL, TRUE, 67.4, 30.5, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (35, 1, 'Parksaal', 157, NULL, TRUE, 75, 32.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (36, 1, 'Parksaal', 158, NULL, TRUE, 82.4, 32.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (37, 1, 'Parksaal', 159, NULL, TRUE, 90.4, 30.6, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (38, 1, 'Parksaal', 160, NULL, TRUE, 67.4, 41.2, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (39, 1, 'Parksaal', 161, NULL, TRUE, 75, 39.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (40, 1, 'Parksaal', 162, NULL, TRUE, 82.4, 39.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (41, 1, 'Parksaal', 163, NULL, TRUE, 90.4, 41.2, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (42, 1, 'Parksaal', 164, NULL, TRUE, 75, 46.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (43, 1, 'Parksaal', 165, NULL, TRUE, 82.4, 46.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (44, 1, 'Parksaal', 166, NULL, TRUE, 67.4, 51.6, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (45, 1, 'Parksaal', 167, NULL, TRUE, 75, 53.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (46, 1, 'Parksaal', 168, NULL, TRUE, 82.4, 53.6, 0, 2, 3, 2, 3);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (47, 1, 'Parksaal', 169, NULL, TRUE, 90.4, 51.9, 0, 2, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (48, 2, 'Festsaalgalerie', 211, NULL, TRUE, 8.3, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (49, 2, 'Festsaalgalerie', 212, NULL, TRUE, 14.8, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (50, 2, 'Festsaalgalerie', 213, NULL, TRUE, 21.3, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (51, 2, 'Festsaalgalerie', 200, NULL, TRUE, 46.6, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (52, 2, 'Festsaalgalerie', 201, NULL, TRUE, 53, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (53, 2, 'Festsaalgalerie', 202, NULL, TRUE, 59.3, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (54, 2, 'Festsaalgalerie', 203, NULL, TRUE, 65.7, 21.9, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (55, 2, 'Festsaalgalerie', 210, NULL, TRUE, 8.7, 28.6, 0, 1, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (56, 2, 'Festsaalgalerie', 209, NULL, TRUE, 18.1, 28.6, 0, 1, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (57, 2, 'Festsaalgalerie', 208, NULL, TRUE, 27.6, 28.6, 0, 0, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (58, 2, 'Festsaalgalerie', 207, NULL, TRUE, 36.7, 28.6, 0, 0, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (59, 2, 'Festsaalgalerie', 206, NULL, TRUE, 45.9, 28.6, 0, 1, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (60, 2, 'Festsaalgalerie', 205, NULL, TRUE, 55.4, 28.6, 0, 1, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (61, 2, 'Festsaalgalerie', 204, NULL, TRUE, 64.6, 28.6, 0, 1, 2, 5, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (62, 3, 'Roter Saal', 56, NULL, TRUE, 14, 10, 0, 0, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (63, 3, 'Roter Saal', 57, NULL, TRUE, 19.2, 10, 0, 0, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (64, 3, 'Roter Saal', 58, NULL, TRUE, 24.4, 10, 0, 0, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (65, 3, 'Roter Saal', 59, NULL, TRUE, 29.6, 10, 0, 0, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (66, 3, 'Roter Saal', 60, NULL, TRUE, 34.8, 10, 0, 0, 4, 2, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (67, 3, 'Roter Saal', 50, NULL, TRUE, 8.6, 20.4, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (68, 3, 'Roter Saal', 51, NULL, TRUE, 13.8, 20.4, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (69, 3, 'Roter Saal', 52, NULL, TRUE, 19, 20.4, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (70, 3, 'Roter Saal', 53, NULL, TRUE, 24.2, 20.4, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (71, 3, 'Roter Saal', 54, NULL, TRUE, 29.4, 20.4, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (72, 3, 'Roter Saal', 55, NULL, TRUE, 34.6, 20.4, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (73, 4, 'Bildersaalgalerie', 220, NULL, TRUE, 13.8, 14.8, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (74, 4, 'Bildersaalgalerie', 221, NULL, TRUE, 20.6, 14.8, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (75, 4, 'Bildersaalgalerie', 222, NULL, TRUE, 27.4, 14.8, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (76, 4, 'Bildersaalgalerie', 223, NULL, TRUE, 34.2, 14.8, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (77, 4, 'Bildersaalgalerie', 224, NULL, TRUE, 41, 14.8, 0, 3, 2, 3, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (78, 4, 'Bildersaalgalerie', 229, NULL, TRUE, 14.2, 20.7, 0, 3, 2, 0, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (79, 4, 'Bildersaalgalerie', 228, NULL, TRUE, 22, 20.7, 0, 2, 2, 0, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (80, 4, 'Bildersaalgalerie', 227, NULL, TRUE, 27.6, 21.8, 0, 2, 4, 0, 4);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (81, 4, 'Bildersaalgalerie', 226, NULL, TRUE, 33.2, 20.7, 0, 2, 2, 0, 2);
INSERT INTO ball_table (id, hall_index, hall_name, table_number, label, sellable, pos_x, pos_y, rotation, seats_top, seats_right, seats_bottom, seats_left) VALUES (82, 4, 'Bildersaalgalerie', 225, NULL, TRUE, 41.1, 20, 0, 3, 2, 0, 2);

-- Committee accounts for the admin area (the admin endpoints are not protected yet)
INSERT INTO app_user (id, email, name, role, graduating_class, last_login_at) VALUES (1, 'ballkomitee@htl-leonding.ac.at', 'Ballkomitee', 'ADMIN', FALSE, NULL);
INSERT INTO app_user (id, email, name, role, graduating_class, last_login_at) VALUES (2, 'finanzteam@htl-leonding.ac.at', 'Finanzteam', 'ADMIN', FALSE, NULL);

-- Seats: one row per seat of every table for sale, all free
INSERT INTO seat (id, table_id, seat_number, status, reserved_until, held_by_order_id, version) SELECT ROW_NUMBER() OVER (ORDER BY t.id, r.X), t.id, r.X, 'FREE', NULL, NULL, 0 FROM ball_table t JOIN SYSTEM_RANGE(1, 40) r ON r.X <= t.seats_top + t.seats_right + t.seats_bottom + t.seats_left WHERE t.sellable;

-- Ticket numbers CARS-0001… are issued from this counter when an order is paid
INSERT INTO ticket_counter (id, next_number) VALUES (1, 1);

-- Generated ids start above the seed rows
ALTER TABLE ticket_category ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE ball_table ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE seat ALTER COLUMN id RESTART WITH 2000;
ALTER TABLE app_user ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE ticket_order ALTER COLUMN id RESTART WITH 1000;
ALTER TABLE ticket ALTER COLUMN id RESTART WITH 1000;
