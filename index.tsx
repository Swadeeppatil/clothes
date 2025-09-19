/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI, Modality, Part } from '@google/genai';

// --- DOM Element Selectors ---
const photoUpload = document.getElementById('photo-upload') as HTMLInputElement;
const photoPreview = document.getElementById('photo-preview') as HTMLImageElement;
const promptInput = document.getElementById('prompt-input') as HTMLTextAreaElement;
const studioModeToggle = document.getElementById('studio-mode-toggle') as HTMLInputElement;
const presetButtons = document.getElementById('preset-buttons') as HTMLDivElement;
const styleButton = document.getElementById('style-button') as HTMLButtonElement;
const loadingSpinner = document.getElementById('loading-spinner') as HTMLDivElement;
const outputSection = document.getElementById('output-section') as HTMLDivElement;
const originalImage = document.getElementById('original-image') as HTMLImageElement;
const styledImage = document.getElementById('styled-image') as HTMLImageElement;
const errorMessage = document.getElementById('error-message') as HTMLDivElement;
const downloadLink = document.getElementById('download-link') as HTMLAnchorElement;
const colorVariantsSection = document.getElementById('color-variants-section') as HTMLDivElement;
const colorVariantsContainer = document.getElementById('color-variants-container') as HTMLDivElement;
const recommendationsSection = document.getElementById('recommendations-section') as HTMLDivElement;
const recommendationsContainer = document.getElementById('recommendations-container') as HTMLDivElement;


// --- State Management ---
let uploadedFile: File | null = null;
let originalImageUrl: string | null = null;

// --- Initialize Gemini AI ---
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
const model = ai.models.generateContent;

// --- Utility Functions ---
/**
 * Converts a File object to a base64 encoded string.
 * @param file The file to convert.
 * @returns A promise that resolves with the base64 string.
 */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}

/**
 * Toggles the loading state of the UI.
 * @param isLoading Whether to show the loading state.
 */
function setLoading(isLoading: boolean) {
  loadingSpinner.classList.toggle('hidden', !isLoading);
  styleButton.disabled = isLoading;
  styleButton.textContent = isLoading ? 'Styling...' : 'Style Me ✨';
}

/**
 * Displays an error message to the user.
 * @param message The error message to display.
 */
function displayError(message: string) {
    errorMessage.textContent = message;
    errorMessage.classList.remove('hidden');
}

/**
 * Hides the error message.
 */
function clearError() {
    errorMessage.classList.add('hidden');
    errorMessage.textContent = '';
}

// --- Event Handlers ---

/**
 * Handles preset button clicks to populate the prompt textarea.
 */
presetButtons.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    // Use event delegation to check if a button with a data-prompt was clicked
    if (target.tagName === 'BUTTON' && target.dataset.prompt) {
        promptInput.value = target.dataset.prompt;
        promptInput.focus(); // Focus the textarea for immediate editing
    }
});

/**
 * Handles the file upload event.
 */
photoUpload.addEventListener('change', () => {
  if (photoUpload.files && photoUpload.files[0]) {
    uploadedFile = photoUpload.files[0];
    
    // Revoke the previous object URL to avoid memory leaks
    if (originalImageUrl) {
      URL.revokeObjectURL(originalImageUrl);
    }

    originalImageUrl = URL.createObjectURL(uploadedFile);
    photoPreview.src = originalImageUrl;
    photoPreview.classList.remove('hidden');
    outputSection.classList.add('hidden'); // Hide previous results
    clearError();
  }
});

/**
 * Handles the style button click event.
 */
styleButton.addEventListener('click', async () => {
  if (!uploadedFile) {
    displayError('Please upload a photo first.');
    return;
  }
  let prompt = promptInput.value.trim();
  if (!prompt) {
    displayError('Please describe the outfit you want to try on.');
    return;
  }

  setLoading(true);
  clearError();
  outputSection.classList.add('hidden');
  colorVariantsSection.classList.add('hidden');
  colorVariantsContainer.innerHTML = '';
  recommendationsSection.classList.add('hidden');
  recommendationsContainer.innerHTML = '';


  try {
    const base64ImageData = await fileToBase64(uploadedFile);
    const mimeType = uploadedFile.type;

    const imagePart = {
      inlineData: {
        data: base64ImageData,
        mimeType,
      },
    };

    // Conditionally add studio mode instruction
    if (studioModeToggle.checked) {
        prompt += ' Also, please remove the original background and replace it with a clean, neutral studio background (like light gray or white).';
    }

    const fullPrompt = `${prompt}. Also, generate 3 additional versions of this image showing the main outfit in different colors. After that, act as a fashion stylist. Based on the original photo and the requested style, suggest 2 alternative outfits. For each suggestion, provide a short text description and also generate an image of me wearing that new outfit.`;

    const textPart = {
      text: fullPrompt,
    };

    const response = await model({
      model: 'gemini-2.5-flash-image-preview',
      contents: {
        parts: [imagePart, textPart],
      },
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    const allParts = response.candidates?.[0]?.content?.parts;
    
    if (!allParts || allParts.length === 0) {
      displayError('The model did not return any content. Please try again.');
      return;
    }

    const imageOutputParts = allParts.filter(part => part.inlineData);
    const textOutputParts = allParts.filter(part => part.text).map(p => p.text!.trim()).filter(Boolean);
    
    if (imageOutputParts && imageOutputParts.length > 0) {
      // Main styled image is the first one
      const mainImagePart = imageOutputParts[0];
      const styledBase64 = mainImagePart.inlineData.data;
      const styledImageUrl = `data:${mainImagePart.inlineData.mimeType};base64,${styledBase64}`;
      
      originalImage.src = originalImageUrl!;
      styledImage.src = styledImageUrl;
      downloadLink.href = styledImageUrl;
      
      // Handle color variations (images at index 1, 2, 3)
      const variantParts = imageOutputParts.slice(1, 4);
      if (variantParts.length > 0) {
        colorVariantsContainer.innerHTML = ''; // Clear previous
        variantParts.forEach(part => {
          const variantBase64 = part.inlineData.data;
          const variantMimeType = part.inlineData.mimeType;
          const variantImageUrl = `data:${variantMimeType};base64,${variantBase64}`;
          
          const img = document.createElement('img');
          img.src = variantImageUrl;
          img.alt = 'Color variation of the styled outfit';
          img.className = 'variant-image';
          img.addEventListener('click', () => {
            styledImage.src = variantImageUrl;
            downloadLink.href = variantImageUrl;
          });
          colorVariantsContainer.appendChild(img);
        });
        colorVariantsSection.classList.remove('hidden');
      }

      // Handle recommendations (images from index 4 onwards)
      const recommendationImageParts = imageOutputParts.slice(4);
      if (recommendationImageParts.length > 0 && textOutputParts.length > 0) {
        recommendationsContainer.innerHTML = ''; // Clear previous
        recommendationImageParts.forEach((recImagePart, index) => {
          const recBase64 = recImagePart.inlineData.data;
          const recMimeType = recImagePart.inlineData.mimeType;
          const recImageUrl = `data:${recMimeType};base64,${recBase64}`;
          
          // Pair image with corresponding text description
          const description = textOutputParts[index] || "A stylish alternative.";

          const card = document.createElement('div');
          card.className = 'recommendation-card';

          const img = document.createElement('img');
          img.src = recImageUrl;
          img.alt = description;

          const p = document.createElement('p');
          p.textContent = description;

          card.appendChild(img);
          card.appendChild(p);

          recommendationsContainer.appendChild(card);
        });
        recommendationsSection.classList.remove('hidden');
      }

      outputSection.classList.remove('hidden');
    } else {
        displayError('Could not generate a styled image. The model may not have returned an image. Please try a different prompt.');
    }

  } catch (error) {
    console.error('Error generating styled image:', error);
    displayError('An error occurred while styling your photo. Please check the console for details and try again.');
  } finally {
    setLoading(false);
  }
});