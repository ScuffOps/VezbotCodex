"use strict";
const planning = /\b(?:manager mode|hear me out|brainstorm\w*|bounce .{0,35}ideas?|be brutally honest|what am i forgetting|who do you agree with|what did we decide|what do you think (?:of|about|we)|should (?:we|i)|which (?:one|option)|help me (?:plan|decide|prioritize)|let's plan|pros and cons|i disagree|budget|deadline|sponsor deal|content ideas?|how (?:should|could) we|give me (?:some )?(?:ideas|advice))\b/i;
class Partner {
  constructor(now = Date.now()) {
    this.nextIdea = now + 45000;
    this.until = 0;
  }
  route(batch, allowed, now = Date.now()) {
    const words = (batch.at(-1)?.words || "").replace(/’/g,"'");
    const set = (mode, ms) => { this.mode = mode; this.until = now + ms; };
    if (now >= this.until) set("casual",0);
    if (/\b(?:let me vent|just (?:venting|listen)|no advice|don't fix it)\b/i.test(words)) set("vent",120000);
    else if (/\b(?:overwhelmed|can't cope|too much for me)\b/i.test(words)) set("support",90000);
    else if (/\b(?:back to (?:the )?(?:game|banter)|casual mode|manager mode off|moving on|anyway(?:s)?|change of subject)\b/i.test(words) && !/anyways?,? (?:should|how|what)/i.test(words)) set("casual",0);
    else if (planning.test(words) && (this.mode !== "vent" || /advice|help me|manager mode|brainstorm/i.test(words))) set("manager",75000);
    const deep = this.mode === "manager" || (this.mode==="casual" &&
      (/\b(?:tradeoffs?|compare|weigh up|debug|diagnose|walk me through|why would|think (?:it |this )?through|risks?|what if)\b/i.test(words) || words.length>240 && words.includes("?")));
    const idea = allowed && now >= this.nextIdea && !["vent","support"].includes(this.mode);
    const style = {
      vent:"Listen. Acknowledge briefly if addressed. No solutions or jokes.",
      support:"Drop teasing. Offer just one small next step if wanted.",
      casual:"Stay conversational and brief. Let jokes land.",
      manager:"Think through tradeoffs. Give a verdict and reason in up to three short spoken sentences. Brainstorm distinct options, build on the best one, test brand fit, audience payoff and workload. Flag scope creep, missing dependencies and suggest the smallest test. Turn rambling into one doable next step. For decisions separate agreement from unresolved questions, never invent owners or deadlines. Invite a quieter contributor with relevant experience only when natural, without putting them on the spot."
    }[this.mode];
    return { idea, effort:deep ? "medium":"low", prompt:[
      "Never announce modes. Judge arguments independently. Back a mod over Veri when warranted, explain why, challenge weak assumptions before costly work, admit uncertainty and correct yourself. No reflexive agreement or contrarianism. Respect topic changes and listen through unfinished pitches.",
      style,
      "Use SAY for ordinary conversation with anyone, even without a direct invitation. Unsolicited suggestions and accountability check-ins require IDEA.",
      idea ? "Rare exception to SKIP for a completed thought in a lull: return IDEA then one specific useful original suggestion, e.g. a clip angle, or a gentle follow-up on an actual prior commitment in context. Only when clearly valuable. Never interrupt, repeat, invent events or assume anyone clipped something. Otherwise SKIP." : "No unsolicited task suggestions or accountability check-ins."
    ].join(" ") };
  }
  delivered(now = Date.now()) { this.nextIdea = now + 480000; }
}
module.exports = {Partner};
