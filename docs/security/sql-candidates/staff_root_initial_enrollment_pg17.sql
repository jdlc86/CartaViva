-- Append-only H1 candidate. The existing grant and consumption record remain authoritative.
BEGIN;
ALTER TABLE sabora.root_bootstrap_grants
 ADD COLUMN registration_session uuid,
 ADD COLUMN registration_challenge uuid,
 ADD COLUMN registration_credential text CHECK(registration_credential ~ '^[0-9a-f]{64}$'),
 ADD COLUMN registration_receipt uuid,
 ADD CONSTRAINT root_bootstrap_registration_shape CHECK(
  ((registration_challenge IS NULL) = (registration_credential IS NULL))
  AND (registration_challenge IS NULL OR registration_session IS NOT NULL)
  AND (registration_receipt IS NULL OR registration_challenge IS NOT NULL)
 );

GRANT SELECT(registration_session,registration_challenge,registration_credential,registration_receipt),
 UPDATE(registration_session,registration_challenge,registration_credential,registration_receipt)
 ON sabora.root_bootstrap_grants TO sabora_root_bootstrap_fn_owner;
-- This owner is NOLOGIN and sealed. Its only writers are the two checked routines.
ALTER POLICY root_bootstrap_grant_consume ON sabora.root_bootstrap_grants
 USING(verifier IS NOT NULL) WITH CHECK(verifier IS NULL OR registration_session IS NOT NULL);
GRANT CREATE ON SCHEMA sabora TO sabora_root_bootstrap_fn_owner;
GRANT sabora_root_bootstrap_fn_owner TO CURRENT_USER WITH SET TRUE, INHERIT TRUE;

CREATE FUNCTION sabora.root_bootstrap_enrollment_candidate(
 p_action text,p_grant uuid,p_subject uuid,p_session uuid,p_challenge uuid,
 p_credential text,p_receipt uuid,p_expires bigint,p_proof text
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $enrollment$
DECLARE
 g sabora.root_bootstrap_grants%ROWTYPE; v_now timestamptz; v_until bigint;
 expected bytea; actual bytea; diff integer:=0; i integer;
BEGIN
 IF p_grant IS NULL OR p_subject IS NULL OR p_expires IS NULL
  OR NOT coalesce(p_proof ~ '^[0-9a-f]{64}$',false)
  OR NOT coalesce(CASE p_action
   WHEN 'check' THEN p_challenge IS NULL AND p_credential IS NULL AND p_receipt IS NULL
   WHEN 'bind' THEN p_session IS NOT NULL AND p_challenge IS NULL AND p_credential IS NULL AND p_receipt IS NULL
   WHEN 'prepare' THEN p_session IS NOT NULL AND p_challenge IS NOT NULL AND p_credential ~ '^[0-9a-f]{64}$' AND p_receipt IS NULL
   WHEN 'record' THEN p_session IS NOT NULL AND p_challenge IS NOT NULL AND p_credential ~ '^[0-9a-f]{64}$' AND p_receipt IS NOT NULL
   ELSE false END,false)
 THEN RAISE EXCEPTION 'root_initial_enrollment_forbidden' USING ERRCODE='42501'; END IF;

 PERFORM 1 FROM sabora.admin_write_ownership WHERE singleton AND owner_user_id IS NULL FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM sabora.staff_members)
  OR EXISTS(SELECT 1 FROM sabora.root_bootstrap_receipt WHERE singleton)
 THEN RAISE EXCEPTION 'root_initial_enrollment_forbidden' USING ERRCODE='42501'; END IF;
 SELECT id,expected_user_id,verifier,issued_at,expires_at,registration_session,
  registration_challenge,registration_credential,registration_receipt INTO
  g.id,g.expected_user_id,g.verifier,g.issued_at,g.expires_at,g.registration_session,
  g.registration_challenge,g.registration_credential,g.registration_receipt
 FROM sabora.root_bootstrap_grants WHERE id=p_grant FOR UPDATE;
 v_now:=clock_timestamp();
 v_until:=floor(extract(epoch FROM v_now)*1000)::bigint;
 IF NOT FOUND OR g.verifier IS NULL OR g.expected_user_id IS DISTINCT FROM p_subject OR g.issued_at>v_now
  OR g.expires_at<=v_now OR p_expires<=v_until OR p_expires::numeric-v_until>15000
 THEN RAISE EXCEPTION 'root_initial_enrollment_forbidden' USING ERRCODE='42501'; END IF;
 expected:=extensions.hmac(convert_to(concat_ws(chr(10),'sabora.root-initial-enrollment.v1',
  session_user::text,p_action,p_grant::text,p_subject::text,coalesce(p_session::text,'-'),
  coalesce(p_challenge::text,'-'),coalesce(p_credential,'-'),coalesce(p_receipt::text,'-'),p_expires::text),
  'UTF8'),g.verifier,'sha256');
 actual:=decode(p_proof,'hex');
 FOR i IN 0..31 LOOP diff:=diff | (get_byte(expected,i)#get_byte(actual,i)); END LOOP;
 IF diff<>0 OR g.registration_receipt IS NOT NULL
 THEN RAISE EXCEPTION 'root_initial_enrollment_forbidden' USING ERRCODE='42501'; END IF;

 IF p_action='check' AND g.registration_challenge IS NULL
  AND g.registration_session IS NOT DISTINCT FROM p_session THEN
  NULL;
 ELSIF p_action='bind' AND g.registration_session IS NULL THEN
  UPDATE sabora.root_bootstrap_grants SET registration_session=p_session WHERE id=p_grant;
 ELSIF p_action='prepare' AND g.registration_session=p_session AND g.registration_challenge IS NULL THEN
  UPDATE sabora.root_bootstrap_grants SET registration_challenge=p_challenge,
   registration_credential=p_credential WHERE id=p_grant;
 ELSIF p_action='record' AND g.registration_session=p_session AND g.registration_challenge=p_challenge
  AND g.registration_credential=p_credential THEN
  UPDATE sabora.root_bootstrap_grants SET registration_receipt=p_receipt WHERE id=p_grant;
 ELSE RAISE EXCEPTION 'root_initial_enrollment_forbidden' USING ERRCODE='42501';
 END IF;
 RETURN floor(extract(epoch FROM g.expires_at)*1000)::bigint;
END;
$enrollment$;

CREATE FUNCTION sabora.require_root_initial_registration_candidate() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $registered$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sabora.root_bootstrap_grants g WHERE g.id=NEW.grant_id
  AND g.expected_user_id=NEW.root_user_id AND g.registration_receipt IS NOT NULL
  AND g.registration_credential=NEW.credential_hash AND g.verifier IS NOT NULL
  AND g.expires_at>clock_timestamp() AND g.registration_session<>NEW.session_id)
 THEN RAISE EXCEPTION 'root_initial_passkey_required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END;
$registered$;

ALTER FUNCTION sabora.root_bootstrap_enrollment_candidate(text,uuid,uuid,uuid,uuid,text,uuid,bigint,text)
 OWNER TO sabora_root_bootstrap_fn_owner;
ALTER FUNCTION sabora.require_root_initial_registration_candidate() OWNER TO sabora_root_bootstrap_fn_owner;
REVOKE ALL ON FUNCTION sabora.root_bootstrap_enrollment_candidate(text,uuid,uuid,uuid,uuid,text,uuid,bigint,text),
 sabora.require_root_initial_registration_candidate() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER root_bootstrap_receipt_requires_passkey BEFORE INSERT ON sabora.root_bootstrap_receipt
 FOR EACH ROW EXECUTE FUNCTION sabora.require_root_initial_registration_candidate();
REVOKE CREATE ON SCHEMA sabora FROM sabora_root_bootstrap_fn_owner;
REVOKE sabora_root_bootstrap_fn_owner FROM CURRENT_USER GRANTED BY CURRENT_USER;
COMMIT;
