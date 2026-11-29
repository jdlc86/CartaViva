import type {FormEvent} from 'react';
import type {RootBootstrapGrant} from '../staff-passkey';

export function RootBootstrapForm({onActivate}: {onActivate: (grant: RootBootstrapGrant) => void}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const grantId = fields.get('grantId');
    const authorizationCode = fields.get('authorizationCode');
    if (typeof grantId === 'string' && typeof authorizationCode === 'string') {
      onActivate({grantId: grantId.trim(), authorizationCode: authorizationCode.trim()});
    }
  };
  return <form onSubmit={submit}>
    <label>Identificador de concesión
      <input required name="grantId" autoComplete="off" maxLength={36} />
    </label>
    <label>Código de autorización
      <input required name="authorizationCode" type="password" autoComplete="off" maxLength={43} />
    </label>
    <button type="submit" className="button button--primary">Activar ROOT con passkey</button>
  </form>;
}
