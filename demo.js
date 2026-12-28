const setup = document.querySelector('#phone-setup');
const preview = document.querySelector('#phone-preview');
const previewButton = document.querySelector('#phone-preview-button');
const title = document.querySelector('#phone-preview-title');
const lifetime = document.querySelector('#demo-lifetime');
const expiry = document.querySelector('#phone-preview-expiry');
const outcomes = preview.querySelectorAll('.demo-outcome');

previewButton.addEventListener('click', () => {
  const showResults = setup.querySelector('input:checked').value === 'full';
  title.textContent = showResults ? 'Full results' : 'Tests only';
  expiry.textContent = 'Link lifetime: ' + lifetime.selectedOptions[0].textContent;
  for (const outcome of outcomes) outcome.hidden = !showResults;
  setup.hidden = true;
  preview.hidden = false;
  title.focus({ preventScroll: true });
});

document.querySelector('#phone-back').addEventListener('click', () => {
  preview.hidden = true;
  setup.hidden = false;
  previewButton.focus({ preventScroll: true });
});

previewButton.disabled = false;
