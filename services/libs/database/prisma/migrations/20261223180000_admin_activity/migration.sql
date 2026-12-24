BEGIN;
CREATE TABLE "AdminActivity" (
 id BIGSERIAL PRIMARY KEY, event TEXT NOT NULL, subject TEXT NOT NULL,
 at TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE FUNCTION kric_record_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE label text; target text;
BEGIN
 IF TG_TABLE_NAME='Simulation' THEN
   target:=NEW."matchId";
   IF TG_OP='INSERT' THEN label:='Fixture registered';
   ELSIF NEW.status IS DISTINCT FROM OLD.status THEN label:='Simulation '||lower(NEW.status);
   ELSE label:='Timing updated'; END IF;
 ELSIF TG_TABLE_NAME='users' THEN
   target:=left(NEW.id,8);
   label:=CASE WHEN NEW.disabled THEN 'Account disabled' ELSE 'Account enabled' END;
 ELSE
   target:=NEW."matchId"||' · '||left(NEW.id,8);
   label:='Message '||lower(NEW.status::text);
 END IF;
 INSERT INTO "AdminActivity"(event,subject) VALUES(label,target);
 RETURN NEW;
END $$;
CREATE TRIGGER kric_fixture_created AFTER INSERT ON "Simulation" FOR EACH ROW EXECUTE FUNCTION kric_record_change();
CREATE TRIGGER kric_fixture_changed AFTER UPDATE ON "Simulation" FOR EACH ROW
 WHEN ((OLD.status,OLD."ballMs",OLD."windowMs",OLD."inningsMs",OLD."breakMs",OLD.repeat)
 IS DISTINCT FROM (NEW.status,NEW."ballMs",NEW."windowMs",NEW."inningsMs",NEW."breakMs",NEW.repeat))
 EXECUTE FUNCTION kric_record_change();
CREATE TRIGGER kric_user_changed AFTER UPDATE ON users FOR EACH ROW WHEN (OLD.disabled IS DISTINCT FROM NEW.disabled) EXECUTE FUNCTION kric_record_change();
CREATE TRIGGER kric_chat_changed AFTER UPDATE ON "ChatMessage" FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION kric_record_change();
COMMIT;
