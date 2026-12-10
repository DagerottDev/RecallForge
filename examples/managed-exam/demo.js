import {mountManagedExam} from './managed-exam.js';
import {createFixtureAdapter} from './fixture-adapter.js';

const container = document.querySelector('#exam-container');
const assignment = document.querySelector('#open-assignment');
const history = document.querySelector('#open-result');
const close = document.querySelector('#unmount');
let exam;
let savedResultRef;
const adapter = createFixtureAdapter(resultId => {
  savedResultRef = resultId;
  history.disabled = false;
  assignment.disabled = true;
});

function show(target) {
  exam?.unmount();
  exam = mountManagedExam(container, {adapter, ...target});
  close.disabled = false;
}

assignment.onclick = () => {
  show({assignmentRef: 'fixture-assignment'});
  assignment.disabled = true;
};
history.onclick = () => show({resultRef: savedResultRef});
close.onclick = () => {
  exam?.unmount();
  exam = undefined;
  assignment.disabled = !history.disabled;
  (history.disabled ? assignment : history).focus();
  close.disabled = true;
};
