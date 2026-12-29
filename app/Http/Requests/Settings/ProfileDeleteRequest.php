<?php

namespace App\Http\Requests\Settings;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class ProfileDeleteRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            // Пароль або код із листа звіряє AccountDeletion.
            'password' => ['required_without:code', 'nullable', 'string'],
            'code' => ['nullable', 'string', 'max:12'],
            'messages' => ['nullable', 'boolean'],
        ];
    }
}
