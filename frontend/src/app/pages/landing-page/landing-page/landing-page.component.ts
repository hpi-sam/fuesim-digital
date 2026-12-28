import {
    Component,
    inject,
    Pipe,
    resource,
    signal,
    PipeTransform,
    SecurityContext,
    ChangeDetectionStrategy,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
    GetExerciseResponseData,
    isAccessKey,
    isExerciseKey,
    isParallelExerciseKey,
} from 'fuesim-digital-shared';
import { escapeRegExp } from 'lodash-es';
import { FormsModule } from '@angular/forms';
import {
    form,
    FormField,
    validate,
    validateAsync,
} from '@angular/forms/signals';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { DomSanitizer } from '@angular/platform-browser';
import { AuthService } from '../../../core/auth.service';
import { ApiService } from '../../../core/api.service';
import { MessageService } from '../../../core/messages/message.service';
import { HeaderComponent } from '../../../shared/components/header/header.component';
import { AutofocusDirective } from '../../../shared/directives/autofocus.directive';
import { FileInputDirective } from '../../../shared/directives/file-input.directive';
import { FooterComponent } from '../../../shared/components/footer/footer.component';
import { DisplayModelValidationComponent } from '../../../shared/validation/display-model-validation/display-model-validation.component';
import { HelpButtonComponent } from '../../../help-button/help-button.component.js';
import { ExerciseService } from '../../../core/exercise.service.js';

@Pipe({
    name: 'sanitizeHtml',
    standalone: true,
})
export class SanitizeHtmlPipe implements PipeTransform {
    private readonly sanitizer = inject(DomSanitizer);

    transform(html: string) {
        return this.sanitizer.sanitize(SecurityContext.HTML, html);
    }
}

@Component({
    selector: 'app-landing-page',
    templateUrl: './landing-page.component.html',
    styleUrls: ['./landing-page.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        HeaderComponent,
        FormsModule,
        AutofocusDirective,
        RouterLink,
        FileInputDirective,
        FooterComponent,
        FormField,
        DisplayModelValidationComponent,
        HelpButtonComponent,
        SanitizeHtmlPipe,
    ],
})
export class LandingPageComponent {
    private readonly apiService = inject(ApiService);
    private readonly router = inject(Router);
    private readonly messageService = inject(MessageService);
    readonly auth = inject(AuthService);
    private readonly ngbModalService = inject(NgbModal);
    private readonly exerciseService = inject(ExerciseService);

    protected readonly applicationConfig =
        this.apiService.applicationConfig.value;
    protected readonly banner = this.apiService.getBanner();

    public loginUrl = this.auth.loginUrl;

    public exerciseHasBeenCreated = false;

    public trainerKey = '';
    public participantKey = '';

    readonly model = signal<{ joinKey: string }>({
        joinKey: '',
    });
    readonly joinForm = form(this.model, async (schemaPath) => {
        validate(schemaPath.joinKey, ({ value }) => {
            if (!isAccessKey(value())) {
                return {
                    kind: 'no_access_key',
                    message:
                        'Die Eingabe muss eine gültige Übungs-PIN (6, 7 oder 8 Ziffern) sein.',
                };
            }
            return null;
        });
        validateAsync(schemaPath.joinKey, {
            params: ({ value }) => value(),
            factory: (key) =>
                resource({
                    params: key,
                    loader: async ({ params }) => {
                        if (isExerciseKey(params)) {
                            return (
                                await this.apiService.exerciseExists(params)
                            ).exists;
                        } else if (isParallelExerciseKey(params)) {
                            return (
                                await this.apiService.parallelExerciseExists(
                                    params
                                )
                            ).exists;
                        }
                        return false;
                    },
                }),
            onSuccess: (result: boolean) => {
                if (!result) {
                    return {
                        kind: 'username_taken',
                        message: `Es existiert keine Übung mit dieser PIN.`,
                    };
                }
                return null;
            },
            onError: () => null,
        });
    });

    public readonly importingExercise = signal<boolean>(false);

    public async createExercise(fileList?: FileList) {
        if (fileList) {
            this.importingExercise.set(true);
        }
        try {
            await this.exerciseService.createExercise(
                fileList,
                (exerciseKeys: GetExerciseResponseData) => {
                    this.trainerKey = exerciseKeys.trainerKey;
                    this.model.set({ joinKey: this.trainerKey });
                    this.participantKey = exerciseKeys.participantKey;
                    this.exerciseHasBeenCreated = true;

                    this.messageService.postMessage({
                        title: 'Übung erstellt',
                        body: 'Sie können nun der Übung beitreten.',
                        color: 'success',
                    });
                }
            );
        } finally {
            this.importingExercise.set(false);
        }
    }

    public pasteExerciseKey(event: ClipboardEvent) {
        const pastedText = event.clipboardData?.getData('text') ?? '';
        const joinUrl = new RegExp(
            `^${escapeRegExp(location.origin)}/exercises.*/(\\d{6,8})$`,
            'u'
        );

        const matches = joinUrl.exec(pastedText);
        if (matches?.[1]) {
            this.model.set({ joinKey: matches[1] });
            event.preventDefault();
        }
    }

    public joinExercise() {
        const key = this.model().joinKey;
        if (isExerciseKey(key)) {
            this.router.navigate(['/exercises', this.model().joinKey]);
        } else if (isParallelExerciseKey(key)) {
            this.router.navigate([
                '/exercises/parallel/join',
                this.model().joinKey,
            ]);
        }
    }
}
