import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ScrollToTopComponent } from '../components/scroll-to-top/scroll-to-top.component';
import { SessionExpiredComponent } from '../components/session-expired/session-expired.component';

@Component({
  selector: 'app-page-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, ScrollToTopComponent, SessionExpiredComponent],
  templateUrl: './layout.component.html',
})
export class LayoutComponent {}
