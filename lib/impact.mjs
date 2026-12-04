import { createHash } from 'node:crypto';

const copy = value => structuredClone(value);
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const states = {
  claim: ['adopted', 'validated', 'rejected'],
  artifact: ['draft', 'approved'],
  task: ['ready', 'waiting', 'cancelled'],
};

// A pure, offline domain experiment. Role labels are not authenticated identities.
export function validate(state) {
  assert(Number.isSafeInteger(state.revision), 'invalid project revision');
  const ids = new Set();
  for (const node of state.nodes) {
    assert(typeof node.id === 'string' && !ids.has(node.id), 'duplicate node');
    ids.add(node.id);
    assert(states[node.kind], 'unknown node kind');
    assert(Array.isArray(node.depends_on), 'dependencies required');
    assert(Number.isSafeInteger(node.revision), 'invalid node revision');
    assert(Array.isArray(node.versions) && node.versions.length, 'versions required');
  }
  const nodes = new Map(state.nodes.map(n => [n.id, n]));
  const visited = new Set(), active = new Set();
  function visit(id) {
    assert(nodes.has(id), 'missing dependency: ' + id);
    assert(!active.has(id), 'dependency cycle');
    if (visited.has(id)) return;
    active.add(id);
    for (const parent of nodes.get(id).depends_on) visit(parent);
    active.delete(id); visited.add(id);
  }
  for (const id of ids) visit(id);
  return state;
}

export function impact(state, roots) {
  validate(state);
  assert(Array.isArray(roots) && roots.length > 0, 'explicit roots required');
  const nodes = new Map(state.nodes.map(n => [n.id, n]));
  const paths = new Map();
  const queue = [...new Set(roots)];
  for (const id of queue) {
    assert(nodes.has(id) && nodes.get(id).kind === 'claim', 'root must be an existing claim');
    paths.set(id, [id]);
  }
  for (let i = 0; i < queue.length; i++) {
    for (const node of state.nodes) {
      if (!paths.has(node.id) && node.depends_on.includes(queue[i])) {
        paths.set(node.id, [...paths.get(queue[i]), node.id]);
        queue.push(node.id);
      }
    }
  }
  return [...paths].map(([id, path]) => ({ id, path }));
}

export function recordFeedback(state, input) {
  validate(state);
  assert(input && typeof input.id === 'string' && input.id.trim(), 'feedback id required');
  assert(!state.feedback.some(f => f.id === input.id), 'feedback already recorded');
  assert(typeof input.text === 'string' && input.text.trim(), 'feedback text required');
  const affected = impact(state, input.roots);
  const next = copy(state);
  next.revision++;
  next.feedback.push({
    id: input.id, text: input.text, roots: [...new Set(input.roots)],
    origin: 'self_authored_demo', root_selection: 'manual', status: 'open',
    affected: affected.map(x => x.id),
  });
  next.sources.push({
    id: 'feedback:' + input.id, kind: 'customer_requirement',
    text: input.text, checked: false, demo: true,
  });
  for (const item of affected) {
    const node = next.nodes.find(n => n.id === item.id);
    node.blockers.push(input.id);
    node.revision++;
    node.status = node.kind === 'task' ? 'blocked' : 'needs_review';
  }
  next.audit.push({ event: 'feedback_recorded', feedback_id: input.id, revision: next.revision, affected });
  return next;
}

function checkActions(state, feedback, actions) {
  assert(Array.isArray(actions), 'actions required');
  const nodes = new Map(state.nodes.map(n => [n.id, n]));
  const sourceMap = new Map(state.sources.map(s => [s.id, s]));
  const actionMap = new Map();
  for (const action of actions) {
    assert(action && !actionMap.has(action.id), 'duplicate action');
    assert(feedback.affected.includes(action.id), 'action outside affected scope');
    const node = nodes.get(action.id);
    assert(action.expected_revision === node.revision, 'stale node revision');
    assert(action.reviewer === node.owner, 'role signature does not match owner');
    assert(typeof action.reason === 'string' && action.reason.trim(), 'review reason required');
    assert(typeof action.content === 'string' && action.content.trim(), 'reviewed content required');
    assert(states[node.kind].includes(action.status), 'invalid target status');
    assert(Array.isArray(action.evidence_ids), 'evidence list required');
    for (const id of action.evidence_ids) assert(sourceMap.has(id), 'unknown evidence');
    if (node.kind === 'claim') {
      assert(action.evidence_ids.length > 0, 'claim review requires evidence');
      if (action.status === 'validated') {
        assert(action.evidence_ids.some(id => {
          const s = sourceMap.get(id);
          return s.kind === 'company_fact' && s.checked === true;
        }), 'customer requirements and community experience cannot validate a product capability');
      }
    }
    actionMap.set(action.id, action);
  }
  assert(actionMap.size === feedback.affected.length, 'every affected object needs a disposition');
  // A ready task cannot rely on draft, rejected or still-blocked work, even indirectly.
  function resolved(id, seen = new Set()) {
    assert(!seen.has(id), 'dependency cycle');
    const nextSeen = new Set([...seen, id]);
    const node = nodes.get(id), a = actionMap.get(id);
    const status = a ? a.status : node.status;
    const blockers = node.blockers.filter(x => x !== feedback.id);
    if (blockers.length || ['draft','rejected','waiting','cancelled','blocked','needs_review'].includes(status)) return false;
    return node.depends_on.every(parent => resolved(parent, nextSeen));
  }
  for (const action of actions) {
    const node = nodes.get(action.id);
    if (node.kind === 'task' && action.status === 'ready') {
      assert(node.depends_on.every(id => resolved(id)), 'ready task has an unresolved dependency');
      assert(node.blockers.every(id => id === feedback.id), 'another feedback still blocks this task');
    }
  }
}

export function prepareResolution(state, feedbackId, actions) {
  validate(state);
  const feedback = state.feedback.find(f => f.id === feedbackId);
  assert(feedback?.status === 'open', 'feedback is not open');
  checkActions(state, feedback, actions);
  return {
    schema_version: 1, base_revision: state.revision, base_digest: hash(state),
    feedback_id: feedbackId, actions: copy(actions),
  };
}

export function commitResolution(state, proposal) {
  // Revalidate the state and all actions at commit, not just at proposal creation.
  assert(proposal.base_revision === state.revision && proposal.base_digest === hash(state),
    'stale proposal: rebase against current feedback and versions');
  const checked = prepareResolution(state, proposal.feedback_id, proposal.actions);
  const next = copy(state);
  next.revision++;
  for (const action of checked.actions) {
    const node = next.nodes.find(n => n.id === action.id);
    node.blockers = node.blockers.filter(id => id !== checked.feedback_id);
    node.revision++;
    const version = {
      version: node.versions.length + 1, content: action.content, status: action.status,
      reviewer: action.reviewer, reason: action.reason,
      evidence_ids: copy(action.evidence_ids), feedback_id: checked.feedback_id,
      based_on: node.depends_on.map(id => ({
        id, revision: state.nodes.find(n => n.id === id).revision,
        reviewed_in_same_batch: checked.actions.some(a => a.id === id),
      })),
    };
    node.versions.push(version);
    node.status = node.blockers.length
      ? (node.kind === 'task' ? 'blocked' : 'needs_review') : action.status;
  }
  next.feedback.find(f => f.id === checked.feedback_id).status = 'reviewed';
  next.audit.push({
    event: 'review_committed', feedback_id: checked.feedback_id,
    revision: next.revision, role_signatures: checked.actions.map(a => a.reviewer),
  });
  return validate(next);
}
