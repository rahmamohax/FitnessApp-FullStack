import { Component, ChangeDetectionStrategy, inject, signal, ElementRef, viewChild, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SmartCoachService } from '../../core/services/smart-coach.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-smart-coach',
  imports: [RouterLink, FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './smart-coach.html' 
})
export class SmartCoachComponent {
  smartCoachService = inject(SmartCoachService);
  private toastService = inject(ToastService);

  scrollContainer = viewChild<ElementRef>('scrollContainer');
  inputText = '';

  constructor() {
    effect(() => {
      // Auto-scroll to bottom whenever messages change
      const msgs = this.smartCoachService.messages();
      setTimeout(() => {
        const el = this.scrollContainer()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      }, 50);
    });
  }

  sendCurrentMessage(): void {
    if (!this.inputText.trim()) return;
    const text = this.inputText;
    this.inputText = '';
    this.smartCoachService.sendMessage(text);
  }

  sendQuickPrompt(prompt: string): void {
    this.smartCoachService.sendMessage(prompt);
  }
}
