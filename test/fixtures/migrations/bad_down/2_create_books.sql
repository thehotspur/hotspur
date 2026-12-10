-- SPDX-License-Identifier: Apache-2.0
CREATE TABLE books (id INTEGER PRIMARY KEY, shelf_id INTEGER REFERENCES shelves (id));
