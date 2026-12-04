import test from 'node:test';
import assert from 'node:assert/strict';
import { impact, recordFeedback, prepareResolution, commitResolution } from '../lib/impact.mjs';
import { sample, firstFeedback, reviewActions } from '../fixture.mjs';
const pending=()=>recordFeedback(sample(),firstFeedback);

test('只影响已显式关联的对象，保留可解释路径与无关访谈任务',()=>{
 const s=sample(), before=structuredClone(s);
 const p=recordFeedback(s,firstFeedback);
 assert.deepEqual(s,before);
 assert.deepEqual(impact(s,firstFeedback.roots).map(x=>x.id).sort(),
  ['claim-data','claim-collaboration','faq','pilot','invite','task-send'].sort());
 assert.deepEqual(p.nodes.find(n=>n.id==='task-interview'),s.nodes.find(n=>n.id==='task-interview'));
 assert.deepEqual(impact(s,['claim-data']).find(x=>x.id==='task-send').path,
  ['claim-data','faq','invite','task-send']);
});

test('重审追加新版本，旧版本、原输入及客户要求保持不变',()=>{
 const p=pending(), before=structuredClone(p);
 const next=commitResolution(p,prepareResolution(p,firstFeedback.id,reviewActions(p)));
 assert.deepEqual(p,before);
 assert.deepEqual(next.nodes.find(n=>n.id==='faq').versions[0],sample().nodes.find(n=>n.id==='faq').versions[0]);
 assert.equal(next.nodes.find(n=>n.id==='faq').versions.length,2);
 assert.equal(next.nodes.find(n=>n.id==='faq').status,'draft');
 assert.equal(next.nodes.find(n=>n.id==='task-send').status,'waiting');
 assert.equal(next.sources.find(s=>s.id==='feedback:feedback-1').kind,'customer_requirement');
});

test('收到第二条反馈后，旧方案提交必须失败',()=>{
 const p=pending(), proposal=prepareResolution(p,firstFeedback.id,reviewActions(p));
 const newer=recordFeedback(p,{id:'feedback-2',roots:['claim-data'],text:'还需要确认离线使用的方式。'});
 assert.throws(()=>commitResolution(newer,proposal),/stale proposal/);
});

test('相同版本号下的内容变化也不能绕过基线校验',()=>{
 const p=pending(), proposal=prepareResolution(p,firstFeedback.id,reviewActions(p));
 const changed=structuredClone(p);changed.nodes[0].versions[0].content='不同内容';
 assert.throws(()=>commitResolution(changed,proposal),/stale proposal/);
});

test('第一条反馈复核不能解除第二条反馈的阻塞',()=>{
 const newer=recordFeedback(pending(),{id:'feedback-2',roots:['claim-data'],text:'需要另核对授权范围。'});
 const next=commitResolution(newer,prepareResolution(newer,firstFeedback.id,reviewActions(newer)));
 assert.equal(next.feedback.find(f=>f.id==='feedback-1').status,'reviewed');
 assert.equal(next.feedback.find(f=>f.id==='feedback-2').status,'open');
 assert.deepEqual(next.nodes.find(n=>n.id==='faq').blockers,['feedback-2']);
 assert.equal(next.nodes.find(n=>n.id==='faq').status,'needs_review');
 assert.equal(next.nodes.find(n=>n.id==='task-send').status,'blocked');
});

test('未解决全部对象、准备发送草稿或引用未知证据均被拒绝',()=>{
 const p=pending(), actions=reviewActions(p);
 assert.throws(()=>prepareResolution(p,firstFeedback.id,actions.slice(1)),/every affected/);
 const send=structuredClone(actions);send.find(a=>a.id==='task-send').status='ready';
 assert.throws(()=>prepareResolution(p,firstFeedback.id,send),/unresolved dependency/);
 const missing=structuredClone(actions);missing[0].evidence_ids=['nonexistent'];
 assert.throws(()=>prepareResolution(p,firstFeedback.id,missing),/unknown evidence/);
});

test('客户要求或社区经验不能直接认证产品能力',()=>{
 const p=pending();
 for(const source of ['feedback:feedback-1','community-placeholder']){
  const actions=reviewActions(p);
  Object.assign(actions.find(a=>a.id==='claim-data'),{status:'validated',evidence_ids:[source]});
  assert.throws(()=>prepareResolution(p,firstFeedback.id,actions),/cannot validate/);
 }
});

test('重复反馈、依赖环和不存在的根节点不会产生部分写入',()=>{
 const p=pending(), before=structuredClone(p);
 assert.throws(()=>recordFeedback(p,firstFeedback),/already recorded/);
 assert.deepEqual(p,before);
 const cycle=sample();cycle.nodes.find(n=>n.id==='claim-data').depends_on=['faq'];
 assert.throws(()=>impact(cycle,['claim-data']),/cycle/);
 assert.throws(()=>impact(sample(),['missing']),/existing claim/);
});

test('提交时重新校验动作，不能把已准备动作篡改成错误角色或发送',()=>{
 const p=pending(), proposal=prepareResolution(p,firstFeedback.id,reviewActions(p));
 proposal.actions[0].reviewer='未签名的角色';
 assert.throws(()=>commitResolution(p,proposal),/role signature/);
 const second=prepareResolution(p,firstFeedback.id,reviewActions(p));
 second.actions.find(a=>a.id==='task-send').status='ready';
 assert.throws(()=>commitResolution(p,second),/unresolved dependency/);
});
