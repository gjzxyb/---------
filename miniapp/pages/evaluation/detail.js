/* eslint-disable @typescript-eslint/no-require-imports */
const { request } = require('../../utils/request');

Page({
  data: { id: '', evaluation: null, answers: {}, answeredCount: 0, progress: 0, saving: false, submitting: false, readOnly: false, error: '' },
  onLoad(options) { this.setData({ id: options.id }); this.load(); },
  async load() {
    try {
      const evaluation = await request(`/api/miniapp/evaluations/${this.data.id}`);
      const answers = {}; evaluation.answers.forEach(item => { answers[item.questionId] = item.score || item.text || ''; });
      const readOnly = ['SUBMITTED', 'EXPIRED', 'CLOSED', 'UPCOMING'].includes(evaluation.status);
      this.setData({ evaluation, answers, readOnly }); this.updateProgress(answers, evaluation.questions);
    } catch (error) { this.setData({ error: error.message }); }
  },
  updateProgress(answers, questions) { const count = questions.filter(item => answers[item.id] !== undefined && answers[item.id] !== '').length; this.setData({ answeredCount: count, progress: questions.length ? Math.round(count * 100 / questions.length) : 0 }); },
  selectScore(event) { if (this.data.readOnly) return; const answers = { ...this.data.answers, [event.currentTarget.dataset.question]: Number(event.currentTarget.dataset.score) }; this.setData({ answers }); this.updateProgress(answers, this.data.evaluation.questions); },
  inputText(event) { if (this.data.readOnly) return; const answers = { ...this.data.answers, [event.currentTarget.dataset.question]: event.detail.value }; this.setData({ answers }); this.updateProgress(answers, this.data.evaluation.questions); },
  payload() { return this.data.evaluation.questions.map(item => { const value = this.data.answers[item.id]; return value === undefined || value === '' ? null : item.type === 'SCALE' ? { questionId: item.id, score: value } : { questionId: item.id, text: value }; }).filter(Boolean); },
  async saveDraft() { await this.persist(false); },
  async submit() {
    const missingIndex = this.data.evaluation.questions.findIndex(item => item.required && (this.data.answers[item.id] === undefined || this.data.answers[item.id] === ''));
    if (missingIndex >= 0) { wx.showToast({ title: `请完成第 ${missingIndex + 1} 题`, icon: 'none' }); wx.pageScrollTo({ selector: `#question-${missingIndex}`, duration: 250 }); return; }
    wx.showModal({ title: '提交评教', content: '提交后不能修改答案，确认提交吗？', success: result => { if (result.confirm) this.persist(true); } });
  },
  async persist(submit) {
    this.setData({ saving: !submit, submitting: submit, error: '' });
    try { await request(`/api/miniapp/evaluations/${this.data.id}`, { method: 'POST', data: { answers: this.payload(), submit } }); wx.showToast({ title: submit ? '提交成功' : '草稿已保存', icon: 'success' }); if (submit) setTimeout(() => wx.navigateBack(), 700); }
    catch (error) { this.setData({ error: error.message }); } finally { this.setData({ saving: false, submitting: false }); }
  },
});
