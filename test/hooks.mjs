// `cloudflare:email` only exists inside Workers: tests get a stand-in.
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (specifier, context, next) => (specifier === 'cloudflare:email'
    ? { url: 'data:text/javascript,export class EmailMessage{constructor(from,to,raw){Object.assign(this,{from,to,raw})}}', shortCircuit: true }
    : next(specifier, context)),
});
