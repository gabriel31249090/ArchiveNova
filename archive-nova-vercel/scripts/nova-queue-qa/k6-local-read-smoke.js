import http from 'k6/http';
import {check,sleep} from 'k6';
import exec from 'k6/execution';

// This regression has no configurable target: only the disposable local Next app.
const BASE='http://127.0.0.1:3108';
export const options={
  scenarios:{public_read_smoke:{executor:'shared-iterations',vus:4,iterations:20,maxDuration:'30s',gracefulStop:'0s'}},
  thresholds:{http_req_failed:[{threshold:'rate==0',abortOnFail:true,delayAbortEval:'5s'}],checks:['rate==1']},
  discardResponseBodies:true,
  maxRedirects:0,
};
export default function(){
  const publicPage=http.get(BASE+'/explore',{timeout:'5s'});
  check(publicPage,{'public browsing remains available':r=>r.status===200});
  const offline=http.get(BASE+'/offline',{timeout:'5s'});
  check(offline,{'offline shell remains available':r=>r.status===200});
  if(publicPage.status>=500||offline.status>=500) exec.test.abort('Local server encountered a 5xx response');
  sleep(0.25);
}
