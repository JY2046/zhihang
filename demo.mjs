import { mkdir, writeFile } from 'node:fs/promises';
import { recordFeedback, impact, prepareResolution, commitResolution } from './lib/impact.mjs';
import { sample, firstFeedback, reviewActions } from './fixture.mjs';
const original=sample();
const pending=recordFeedback(original, firstFeedback);
const paths=impact(original,firstFeedback.roots);
const proposal=prepareResolution(pending,firstFeedback.id,reviewActions(pending));
const reviewed=commitResolution(pending,proposal);
const unaffected=original.nodes.filter(n=>!paths.some(p=>p.id===n.id)).map(n=>n.id);
const report={
  mode:'offline_rule_validation', real_model_called:false, zhihu_api_called:false,
  coginex_connected:false, authenticated_users:false,
  root_selection:'manual', original, pending, proposal, reviewed,
  affected:paths, unaffected,
  note:'角色签名为样例署名，不是多人鉴权；复核后材料仍为待审草稿，未自动发送。',
};
const out=new URL('./output/',import.meta.url);
await mkdir(out,{recursive:true});
await writeFile(new URL('replay.json',out),JSON.stringify(report,null,2)+'\n');
const lines=['# 知航核心机制回放','',
 '离线规则验证；全部为自制案例；未调用模型、知乎或 Cogine X。','',
 '反馈：'+firstFeedback.text,'','| 对象 | 影响路径 | 重审后状态 |','| --- | --- | --- |',
 ...paths.map(p=>'| '+p.id+' | '+p.path.join(' → ')+' | '+reviewed.nodes.find(n=>n.id===p.id).status+' |'),
 '', '未受影响：'+unaffected.join('、'),
 '', '每个受影响对象均保留 V1 与 V2；草稿不会自动成为批准材料。'];
await writeFile(new URL('回放报告.md',out),lines.join('\n')+'\n');
console.log(JSON.stringify({mode:report.mode,affected:paths.length,unaffected,revision:reviewed.revision,output:'output/replay.json'}));
