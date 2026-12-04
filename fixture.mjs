// Entirely self-authored sample material. No real customers or platform identities.
export function sample() {
  const node = (id, kind, title, owner, depends_on, content, status) => ({
    id, kind, title, owner, depends_on, status, revision: 1, blockers: [],
    versions: [{ version: 1, content, status, evidence_ids: [] }],
  });
  return {
    schema_version: 1, demo: true, revision: 0,
    project: { id: 'demo-first-overseas-pilot', title: '英语市场首次试用项目' },
    sources: [
      {id:'technical-note',kind:'company_fact',checked:true,demo:true,
       text:'演示技术说明：当前设计可调用云端模型；尚未验证真实客户文件的纯本地处理方案。'},
      {id:'community-placeholder',kind:'community_experience',checked:false,demo:true,
       text:'待检索：企业买家在试用前会问哪些数据处理问题？这只是检索题目，不是已取得的知乎回答。'},
    ],
    nodes: [
      node('claim-data','claim','试用的数据处理方式','技术负责人',[],
        '当前试用方案允许调用云端模型。','adopted'),
      node('claim-collaboration','claim','首轮试用范围','产品负责人',[],
        '先以单人体验验证基础功能。','adopted'),
      node('faq','artifact','英文 FAQ','商务负责人',['claim-data'],
        'All customer files always stay on your device.（自制错误表述，用于触发重审）','draft'),
      node('pilot','artifact','试用计划','产品负责人',['claim-data','claim-collaboration'],
        '邀请一位用户，使用云模型体验样例资料。','draft'),
      node('invite','artifact','英文试用邀请','商务负责人',['faq','pilot'],
        'Please join the pilot under the scope described in our FAQ.','draft'),
      node('task-send','task','发送试用邀请','商务负责人',['invite'],
        '等待材料审核，尚未发送。','waiting'),
      node('claim-segment','claim','目标客群假设','产品负责人',[],
        '先访谈有跨语言协作需求的小型团队，需求仍待验证。','adopted'),
      node('task-interview','task','安排需求访谈','商务负责人',['claim-segment'],
        '准备访谈提纲，核对目标用户是否确有痛点。','ready'),
    ],
    feedback: [], audit: [],
  };
}

export const firstFeedback = {
  id:'feedback-1',roots:['claim-data','claim-collaboration'],
  text:'我们希望三位同事共用项目资料，但不允许把客户文件发送给外部云端模型。',
};

export function reviewActions(state, feedbackId = 'feedback-1') {
  const text = {
    'claim-data':'本轮只用自制样例；真实客户文件处理方案需另行技术验证，暂不作纯本地能力承诺。',
    'claim-collaboration':'新增三人协作验证任务；在目标环境实测完成前，不承诺支持该客户的协作范围。',
    faq:'For this pilot, please use the provided sample data. Processing of customer files and your team setup require further confirmation.',
    pilot:'分开验证三人协作与数据处理要求；技术确认前仅使用自制样例，不接收真实客户文件。',
    invite:'We have recorded your team and data-processing requirements. We will confirm a suitable pilot scope after technical review.',
    'task-send':'等待 FAQ、试用计划及客户回复终审；当前不发送邀请。',
  };
  return state.feedback.find(f=>f.id===feedbackId).affected.map(id => {
    const n=state.nodes.find(n=>n.id===id);
    return {id,expected_revision:n.revision,reviewer:n.owner,
      status:n.kind==='claim'?'adopted':n.kind==='artifact'?'draft':'waiting',
      content:text[id],reason:'根据演示客户要求缩小试点范围；新增待验证事项，保留原版本。',
      evidence_ids:['feedback:'+feedbackId,'technical-note']};
  });
}
