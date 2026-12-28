import { createContext } from 'react';

/** Назва розділу, відкритого в огляді: блок із такою самою назвою свій заголовок не повторює. */
export const EmbedTitleContext = createContext<string | null>(null);
