import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';

import { Icon } from '../../../components/icon/icon';
import { AdminSidebar } from '../../../components/admin-sidebar/admin-sidebar';
import { ShopSidebar } from '../../../components/shop-sidebar/shop-sidebar';
import { ShopAdminService, ShopSession } from '../../../services/shop-admin';
import { ThemeService } from '../../../services/theme';


@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, Icon, AdminSidebar, ShopSidebar],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss'
})
export class AdminLayout implements OnInit {

  private readonly shopAdmin = inject(ShopAdminService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly theme = inject(ThemeService);

  session: ShopSession | null = null;

  /** Menú del admin de barbería en pantallas pequeñas. */
  menuOpen = false;

  ngOnInit(): void {
    this.shopAdmin.session().subscribe({
      next: session => {
        this.session = session;
        this.cdr.detectChanges();
      },
      error: () => this.router.navigateByUrl('/login')
    });
  }

  get isDark(): boolean {
    return this.theme.theme === 'dark';
  }

  get userName(): string {
    const user = this.session?.user;
    return user ? `${user.first_name} ${user.last_name}`.trim() : '';
  }
}
