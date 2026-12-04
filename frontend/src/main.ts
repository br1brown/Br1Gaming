import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { environment } from './environments/environment';

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => {
    console.error(err);
    renderFatalBootError();
  });

/** Bootstrap fallito (appInitializer o simili): l'albero dei componenti non esiste mai,
 *  `<app-root>` resta vuoto. Markup puro, senza TranslateService (proprio ciò che può aver
 *  fallito) né Angular: il framework non è mai partito. Stile via classi Bootstrap (già nel
 *  bundle CSS) per restare coerente col tema chiaro/scuro di theme-init.js. */
function renderFatalBootError(): void {
  const it = (navigator.language || '').toLowerCase().startsWith('it');
  const text = it
    ? {
        title: 'Impossibile avviare l\'app',
        body: 'Si è verificato un problema durante il caricamento. Riprova tra qualche istante.',
        retry: 'Ricarica'
      }
    : {
        title: 'Unable to start the app',
        body: 'Something went wrong while loading. Please try again in a moment.',
        retry: 'Reload'
      };

  document.title = `${text.title} | ${environment.appName}`;
  const wrapper = document.createElement('div');
  wrapper.className = 'd-flex flex-column align-items-center justify-content-center text-center p-4';
  wrapper.style.minHeight = '100dvh';
  const title = document.createElement('h1');
  title.className = 'h4 mb-2';
  title.textContent = text.title;
  const body = document.createElement('p');
  body.className = 'text-body-secondary mb-4';
  body.textContent = text.body;
  // Listener e non `onclick` nel markup: la CSP di produzione blocca i gestori inline.
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn btn-primary';
  retry.textContent = text.retry;
  retry.addEventListener('click', () => location.reload());
  wrapper.append(title, body, retry);
  document.body.replaceChildren(wrapper);
}
