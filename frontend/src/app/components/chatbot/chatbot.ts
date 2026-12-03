import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  inject,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import { AuthService } from '../../services/auth';
import { Icon } from '../icon/icon';
import { ChatAction, ChatAssistant, ChatReply } from './chat-assistant';


interface Message extends ChatReply {
  from: 'bot' | 'user';
}


@Component({
  selector: 'app-chatbot',
  imports: [FormsModule, Icon],
  templateUrl: './chatbot.html',
  styleUrl: './chatbot.scss'
})
export class Chatbot implements OnInit {

  private readonly assistant = inject(ChatAssistant);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly launcher = viewChild<ElementRef<HTMLButtonElement>>('launcher');

  /** No se muestra en las páginas de administración. */
  hidden = false;
  open = false;
  typing = false;
  draft = '';
  messages: Message[] = [];

  private token: string | null = null;
  private pending: Subscription | null = null;

  ngOnInit(): void {
    this.reset();
    this.onNavigate(this.router.url);

    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(event => this.onNavigate(event.urlAfterRedirects));
  }

  toggle(): void {
    this.open = !this.open;

    if (this.open) {
      this.checkSession();
      this.scrollDown();
      setTimeout(() => this.field()?.nativeElement.focus(), 60);
    }
  }

  close(): void {
    this.open = false;
    setTimeout(() => this.launcher()?.nativeElement.focus());
  }

  submit(): void {
    const text = this.draft.trim();

    if (text) {
      this.draft = '';
      // Los enlaces de reserva dan acceso a ella: no se dejan a la vista.
      this.ask(text, /reserva\/|^[\w-]{24,}$/.test(text) ? 'Consultar mi reserva' : text);
    }
  }

  run(action: ChatAction): void {
    if (action.send) {
      this.ask(action.send, action.label);
      return;
    }

    if (action.link) {
      // En pantallas pequeñas el chat taparía la página.
      if (innerWidth <= 600) {
        this.open = false;
      }
      this.router.navigateByUrl(action.link);
    }
  }

  restart(): void {
    this.reset();
    this.scrollDown();
  }

  private ask(command: string, label: string): void {
    if (this.typing) {
      return;
    }

    this.checkSession();
    this.messages.push({ from: 'user', text: label });
    this.typing = true;
    this.scrollDown();

    this.pending = this.assistant.answer(command).subscribe(response => {
      this.messages.push({ from: 'bot', ...response });
      this.typing = false;
      this.cdr.detectChanges();
      this.scrollDown(true);
    });
  }

  private onNavigate(url: string): void {
    this.hidden = /^\/admin(\/|\?|$)/.test(url);

    if (this.hidden) {
      this.open = false;
    }

    this.checkSession();
    this.cdr.detectChanges();
  }

  /** Al iniciar o cerrar sesión se borra la conversación (puede tener reservas). */
  private checkSession(): void {
    if (this.auth.getToken() !== this.token) {
      this.reset();
    }
  }

  private reset(): void {
    this.pending?.unsubscribe();
    this.token = this.auth.getToken();
    this.typing = false;
    this.messages = [{ from: 'bot', ...this.assistant.welcome() }];
  }

  /** Con una respuesta larga se muestra desde su comienzo. */
  private scrollDown(toLast = false): void {
    setTimeout(() => {
      const box = this.log()?.nativeElement;

      if (!box) {
        return;
      }

      const bubbles = box.querySelectorAll<HTMLElement>('.message');
      const last = bubbles[bubbles.length - 1];
      box.scrollTop = toLast && last ? last.offsetTop - 12 : box.scrollHeight;
    }, 30);
  }
}
