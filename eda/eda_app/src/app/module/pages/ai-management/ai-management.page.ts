import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { AlertService, SpinnerService } from '@eda/services/service.index';
import { AssistantService } from '@eda/services/api/assistant.service';
import { IaFormStateService } from '@eda/services/shared/IaFormState.service';
import { DropdownModule } from 'primeng/dropdown';

@Component({
  selector: 'app-ai-management',
  standalone: true,
  templateUrl: 'ai-management.page.html',
  imports: [CommonModule, ReactiveFormsModule, DropdownModule],
  styleUrls: ['./ai-management.page.css']
})
export class AiManagementPage implements OnInit {

  private fb = inject(FormBuilder);
  private alertService = inject(AlertService);
  private assistantService = inject(AssistantService);
  private spinnerService = inject(SpinnerService);
  private iaFormStateService = inject(IaFormStateService)


  isSubmitting = signal(false);
  availableEnabled = signal(false);
  strictChartsEnabled = signal(false);
  showApiKey = signal(false);
  showAwsSecretKey = signal(false);

  providerOptions = [
    { label: 'OpenAI', value: 'openai' },
    { label: 'Anthropic', value: 'anthropic' },
    { label: 'Bedrock', value: 'bedrock' },
    { label: 'Qwen', value: 'qwen' },
  ];

  aiForm: FormGroup;

  get isBedrock(): boolean {
    return this.aiForm.get('PROVIDER')?.value === 'bedrock';
  }

  get isQwen(): boolean {
    return this.aiForm.get('PROVIDER')?.value === 'qwen';
  }

  constructor() {
    this.aiForm = this.fb.group({
      PROVIDER: ['openai', Validators.required],
      API_KEY: ['', Validators.required],
      BASE_URL: [''],
      AWS_ACCESS_KEY: [''],
      AWS_SECRET_KEY: [''],
      AWS_REGION: [''],
      MODEL: ['', Validators.required],
      CONTEXT: ['', Validators.required],
      AVAILABLE: [false],
      STRICT_CHARTS: [false],
      LIMIT: [100, [Validators.required, Validators.min(1)]],
      MAX_TOKENS: [1000, [Validators.required, Validators.min(1)]],
      EDA_APP_URL: ['', Validators.required],
      MCP_URL: ['', Validators.required],
    });
  }

  async ngOnInit(): Promise<void> {
    await this.loadConfig();
  }

  private async loadConfig() {
    try {
      this.spinnerService.on();
      const res = await lastValueFrom(this.assistantService.getConfig());
      const cfg = res.config;
      this.aiForm.patchValue({
        PROVIDER: cfg.PROVIDER ?? 'openai',
        API_KEY: this.API_KEY_PLACEHOLDER,
        BASE_URL: cfg.BASE_URL ?? '',
        AWS_ACCESS_KEY: cfg.AWS_ACCESS_KEY ?? '',
        AWS_SECRET_KEY: cfg.AWS_SECRET_KEY ? this.AWS_SECRET_PLACEHOLDER : '',
        AWS_REGION: cfg.AWS_REGION ?? '',
        MODEL: cfg.MODEL,
        CONTEXT: cfg.CONTEXT,
        AVAILABLE: cfg.AVAILABLE,
        STRICT_CHARTS: cfg.STRICT_CHARTS ?? false,
        LIMIT: cfg.LIMIT,
        MAX_TOKENS: cfg.MAX_TOKENS ? cfg.MAX_TOKENS : 1000,
        EDA_APP_URL: cfg.EDA_APP_URL ? cfg.EDA_APP_URL : '',
        MCP_URL: cfg.MCP_URL ? cfg.MCP_URL : '',
        MCP_EMAIL: cfg.MCP_EMAIL ? cfg.MCP_EMAIL : '',
        MCP_PASSWORD: cfg.MCP_PASSWORD ? cfg.MCP_PASSWORD : '',
      });
      this.availableEnabled.set(cfg.AVAILABLE);
      this.strictChartsEnabled.set(cfg.STRICT_CHARTS ?? false);
      this.iaFormStateService.setFormData(cfg);
    } catch (err: any) {
      this.alertService.addError(err);
    } finally {
      this.spinnerService.off();
    }
  }

  toggleAvailable() {
    this.availableEnabled.update(v => !v);
    this.aiForm.patchValue({ AVAILABLE: this.availableEnabled() });
  }

  toggleStrictCharts() {
    this.strictChartsEnabled.update(v => !v);
    this.aiForm.patchValue({ STRICT_CHARTS: this.strictChartsEnabled() });
  }

  toggleShowApiKey() {
    this.showApiKey.update(v => !v);
  }

  readonly API_KEY_PLACEHOLDER = 'you should know..... ;)';
  readonly AWS_SECRET_PLACEHOLDER = 'you should know..... ;)';

  toggleShowAwsSecretKey() {
    this.showAwsSecretKey.update(v => !v);
  }

  async handleSubmit() {
    if (this.aiForm.invalid) return;
    this.isSubmitting.set(true);
    try {
      const payload = { ...this.aiForm.value };
      if (payload.API_KEY === this.API_KEY_PLACEHOLDER) {
        delete payload.API_KEY;
      }
      if (payload.AWS_SECRET_KEY === this.AWS_SECRET_PLACEHOLDER) {
        delete payload.AWS_SECRET_KEY;
      }
      this.iaFormStateService.setFormData(payload); 
      await lastValueFrom(this.assistantService.saveConfig(payload));
      this.alertService.addSuccess($localize`:@@aiConfigSaved:Configuración de IA guardada correctamente`);
    } catch (err: any) {
      this.alertService.addError(err);
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
