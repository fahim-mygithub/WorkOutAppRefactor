import{c as e}from"./index-v2TsG3Qa.js";/**
 * @license lucide-react v0.515.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const i=[["path",{d:"M5 12h14",key:"1ays0h"}]],h=e("minus",i),p=5,c=5;function f(s,n,u=p){return Math.max(0,Math.round((s+n*u)*100)/100)}function g(s,n,u=1){return Math.max(0,Math.round(s+n*u))}function m(s,n,u=c){return Math.max(0,Math.round(s+n*u))}function M(s){const n=[],u=new Map;return s.forEach((t,o)=>{if(t.isSuperset&&t.supersetId){const r=u.get(t.supersetId);if(r)r.exercises.push(t),r.exerciseIndices.push(o),r.titles.push(t.customTitle||t.exercise.name);else{const a={id:t.supersetId,isSuperset:!0,exercises:[t],exerciseIndices:[o],firstExercise:t,firstExerciseIndex:o,titles:[t.customTitle||t.exercise.name]};u.set(t.supersetId,a),n.push(a)}}else{const r={id:t.id||`exercise-${o}`,isSuperset:!1,exercises:[t],exerciseIndices:[o],firstExercise:t,firstExerciseIndex:o,titles:[t.customTitle||t.exercise.name]};n.push(r)}}),n}function E(s=0){return String.fromCharCode(65+s%26)}export{h as M,p as W,E as a,f as b,g as c,M as g,m as n};
