CREATE TABLE patient_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    scan_setup TEXT NOT NULL DEFAULT 'manual' CHECK (scan_setup IN ('manual', 'scanbox-pro')),
    reminder_time TEXT CHECK (
        reminder_time IS NULL OR (
            reminder_time GLOB '[0-2][0-9]:[0-5][0-9]'
            AND substr(reminder_time, 1, 2) <= '23'
        )
    )
);
