/**
 * Озвучення постів і статей голосом пристрою (Web Speech API).
 * Повторний виклик під час читання зупиняє озвучення.
 */
export function speakText(
    text: string,
    lang = 'uk-UA',
): 'started' | 'stopped' | 'unsupported' {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return 'unsupported';
    }
    const synth = window.speechSynthesis;
    if (synth.speaking) {
        synth.cancel();

        return 'stopped';
    }
    const clean = text
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[#*_>`~]/g, '')
        .trim();
    if (clean === '') {
        return 'stopped';
    }
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = lang;
    utterance.rate = 1;
    const voice = synth
        .getVoices()
        .find((v) =>
            v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()),
        );
    if (voice) {
        utterance.voice = voice;
    }
    synth.speak(utterance);

    return 'started';
}
