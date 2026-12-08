-- Activate at cutover. Even a rolled-back application must not perform blind writes.
BEGIN;
CREATE OR REPLACE FUNCTION require_versioned_presentation_save() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('presentation.versioned_save', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Reload the presentation before saving' USING ERRCODE = '40001';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE TRIGGER require_versioned_content BEFORE UPDATE ON "Presentation"
FOR EACH ROW EXECUTE FUNCTION require_versioned_presentation_save();
CREATE OR REPLACE TRIGGER require_versioned_title BEFORE UPDATE OF title ON "BaseDocument"
FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title AND OLD.type = 'PRESENTATION')
EXECUTE FUNCTION require_versioned_presentation_save();
COMMIT;
