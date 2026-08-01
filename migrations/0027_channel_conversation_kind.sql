-- Personal agent conversations are ordinary private NIP-29 stream channels.
-- Keep the dashboard classification nullable so existing and team channels
-- retain their current behaviour, while a promoted conversation can clear it.
ALTER TABLE channels
ADD COLUMN conversation_kind TEXT NULL
CHECK (conversation_kind IS NULL OR conversation_kind = 'personal_agent');
