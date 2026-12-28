export type FlashToast = {
    type: 'success' | 'info' | 'warning' | 'error';
    message: string;
    /** Дію можна скасувати: у повідомленні буде «Повернути». */
    undo?: { kind: 'post' | 'comment' | 'photo'; id: number };
};
