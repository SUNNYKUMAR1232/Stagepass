CREATE TABLE events (
  id UUID PRIMARY KEY,
  event_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  venue TEXT NOT NULL,
  category TEXT NOT NULL,
  starts_at TIMESTAMPTZ(3) NOT NULL,
  ticket_price_minor INTEGER NOT NULL CHECK (ticket_price_minor >= 0),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ(3)
);
CREATE INDEX events_starts_at_id_idx ON events(starts_at, id);
CREATE INDEX events_category_starts_at_id_idx ON events(category, starts_at, id);
CREATE INDEX events_ticket_price_minor_id_idx ON events(ticket_price_minor, id);

CREATE TABLE event_inventory (
  event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE ON UPDATE CASCADE,
  total_seats INTEGER NOT NULL CHECK (total_seats >= 0),
  available_seats INTEGER NOT NULL CHECK (available_seats BETWEEN 0 AND total_seats)
);
