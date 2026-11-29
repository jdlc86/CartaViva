import {type FormEvent, useRef, useState} from 'react';
import {createStaffPasskey, supportsPasskeyRegistration, type RootBootstrapGrant} from '../staff-passkey';
import {EnrollmentError, type StaffEnrollmentGateway} from '../staff-enrollment-gateway';

export function RootBootstrapForm({onActivate,gateway}: {
  onActivate: (grant: RootBootstrapGrant) => void;
  gateway: StaffEnrollmentGateway;
}) {
  const active = useRef(false);
  const grant = useRef<RootBootstrapGrant | null>(null);
  const [state, setState] = useState<'initial'|'working'|'session'|'registered'|'uncertain'>('initial');
  const [message, setMessage] = useState('');
  const register = async (selected:RootBootstrapGrant,authProof?:string) => {
    if(active.current)return;
    active.current=true;
    setState('working');
    setMessage('Completa el registro de la passkey en tu dispositivo.');
    let submitted=false;
    try {
      if(authProof!==undefined){
        const accepted=await gateway.request('accept',{enrollmentId:selected.grantId,
          authorizationCode:selected.authorizationCode,authProof});
        if(accepted?.state!=='accepted'||accepted.enrollmentId!==selected.grantId)throw new EnrollmentError(503);
      }
      const options=await gateway.request('options',{});
      if(typeof options?.ticket!=='string')throw new EnrollmentError(503);
      const credential=await createStaffPasskey(options.options);
      submitted=true;
      const result=await gateway.request('register',{ticket:options.ticket,credential,correlationId:crypto.randomUUID()});
      if(result?.state!=='registered'||result.enrollmentId!==selected.grantId)throw new EnrollmentError(503);
      setMessage('Passkey registrada. Identifícate de nuevo para activar ROOT.');
      setState('registered');
    } catch(error) {
      if(!submitted&&error instanceof DOMException&&error.name==='NotAllowedError'){
        setMessage('Se canceló la verificación. Puedes volver a registrar la passkey.');
        setState('session');
      } else {
        setMessage('No se pudo confirmar el registro. Si la passkey ya existe, intenta la activación o contacta con el operador.');
        setState('uncertain');
      }
    } finally {
      active.current=false;
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(active.current)return;
    const fields = new FormData(event.currentTarget);
    const grantId = fields.get('grantId');
    const authorizationCode = fields.get('authorizationCode');
    const authProof = fields.get('authProof');
    if (typeof grantId !== 'string' || typeof authorizationCode !== 'string') return;
    const selected={grantId:grantId.trim().toLowerCase(),authorizationCode:authorizationCode.trim()};
    if((event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-action')==='register'){
      if(!supportsPasskeyRegistration()||typeof authProof!=='string'||authProof.trim().length<32){
        setMessage('Introduce la prueba privada y usa un navegador compatible con passkeys.');
        return;
      }
      grant.current=selected;
      event.currentTarget.reset();
      void register(selected,authProof.trim());
    } else {
      onActivate(selected);
    }
  };
  if(state!=='initial')return <div>
    <p role={state==='uncertain'?'alert':'status'}>{message}</p>
    {state==='session'&&<button type="button" className="button button--primary"
      onClick={()=>{if(grant.current)void register(grant.current);}}>Continuar registro de passkey</button>}
    {(state==='registered'||state==='uncertain')&&<button type="button" className="button button--primary"
      onClick={()=>{if(grant.current)onActivate(grant.current);}}>Activar ROOT con passkey</button>}
  </div>;
  return <form onSubmit={submit}>
    {message&&<p role="alert">{message}</p>}
    <label>Identificador de concesión
      <input required name="grantId" autoComplete="off" maxLength={36} />
    </label>
    <label>Código de autorización
      <input required name="authorizationCode" type="password" autoComplete="off" maxLength={43} />
    </label>
    <label>Prueba privada de Auth
      <input name="authProof" type="password" autoComplete="off" maxLength={512} />
    </label>
    <button type="submit" className="button button--primary" data-action="register">Registrar primera passkey</button>
    <button type="submit" className="button button--primary">Activar ROOT con passkey</button>
  </form>;
}
