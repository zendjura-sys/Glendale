<?php

namespace App\Http\Requests\Settings;

use App\Concerns\ProfileValidationRules;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class ProfileUpdateRequest extends FormRequest
{
    use ProfileValidationRules;

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...$this->profileRules($this->user()->id),
            ...$this->aboutRules($this->user()->id),
            'email_social' => ['sometimes', 'boolean'],
            // Новини GameCon на пошту (№284) — лише за згодою, у preferences.
            'news_email' => ['sometimes', 'boolean'],
        ];
    }

    protected function prepareForValidation(): void
    {
        // Поля не надіслали — налаштування лишається як було.
        if ($this->has('is_private')) {
            $this->merge(['is_private' => $this->boolean('is_private')]);
        }
        if ($this->has('news_email')) {
            $this->merge(['news_email' => $this->boolean('news_email')]);
        }
        if ($this->has('email_social')) {
            $this->merge(['email_social' => $this->boolean('email_social')]);
        }
    }
}
