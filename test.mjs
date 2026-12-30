import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createState, active, update, snapshot, step, interval, series} from './model.js';

const clusters = JSON.parse(readFileSync(new URL('./clusters.json', import.meta.url)));
for (const cluster of clusters) {
  test(cluster.id + ' rolls one replica per interval only after approval', () => {
    const state = createState(cluster, 0);
    const {name, replicas} = cluster.workloads[1];
    assert.equal(step(cluster, state, 5000), false);
    assert.throws(() => update(cluster,state,name,'request',5000,'Duplicate'), /already/);
    update(cluster,state,name,'approve',5000);
    assert.throws(() => update(cluster,state,name,'reject',5001), /pending/);
    for (let i=0; i<replicas; i++) {
      step(cluster,state,5000+i*interval);
      assert.equal(active(state,name).done,i);
      assert.equal(snapshot(cluster,state)[1].ready,replicas-1);
    }
    step(cluster,state,5000+replicas*interval);
    assert.equal(active(state,name),undefined);
    assert.equal(snapshot(cluster,state)[1].ready,replicas);
    assert.equal(step(cluster,state,100000),false);
    assert.equal(state.events[0].text,'Rolling restart completed');
  });
  test(cluster.id + ' rejects invalid requests and leaves rejected workloads intact', () => {
    const state=createState(cluster,0);
    const {name}=cluster.workloads[0];
    const before=snapshot(cluster,state);
    for(const reason of ['   ','x'.repeat(121)]) assert.throws(()=>update(cluster,state,name,'request',1,reason),/reason/);
    update(cluster,state,name,'request',2,'Reload configuration');
    update(cluster,state,name,'reject',3);
    assert.throws(()=>update(cluster,state,name,'approve',4),/pending/);
    assert.deepEqual(snapshot(cluster,state),before);
  });
}
test('chart ranges agree at the same time',()=>{
  const last = stride => series(1,61,10000,stride,50,10).at(-1);
  assert.equal(last(1), last(24));
});
